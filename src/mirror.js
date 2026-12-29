// A copy of each GitHub vault on this device, so it opens with no connection: in a folder the person picks (Chrome
// and Edge on a computer, e.g. the repo's clone), else in the browser (IndexedDB). It's kept in step with GitHub
// whenever the vault opens or reloads: only the files whose sha changed are downloaded. GitHub stays the main copy.
// A file changed on the disk (an agent, another editor) is never overwritten: it shows as it is, marked as not on
// GitHub. `withLocal` (src/local.js) sends a GitHub vault's reads and saves here; this passes them on to GitHub.
// A save made while GitHub can't be reached waits in the copy and is uploaded, as its own commit, once it can.

import { GitHubError, blobSha, decodeFile } from "./github.js";
import { BrowserFiles, FolderFiles, folderOf, folderPermission, keepFolder, forgetFolder, idb, idsWithFiles } from "./local.js";

export const mirrorId = (r) => `mirror:${r.id}`;
const prefixOf = (r) => (r.folder ? `${r.folder.replace(/\/+$/, "")}/` : "");
/** Where a vault's saves go, for the ones that wait: its settings can name another repo by the time they upload. */
const goesTo = (r) => `${r.owner}/${r.repo} (${r.branch || "main"})`;
/** GitHub's owners and repos are the same in upper and lower case; branches aren't. */
const sameName = (to) => to.replace(/^\S+/, (name) => name.toLowerCase());
/** The other repo a waiting save was made for, or "". */
const heldFor = (r, p) => (p?.to && sameName(p.to) !== sameName(goesTo(r)) ? p.to : "");
const heldText = (r, p) => `It was saved for ${p.to}, and this vault is ${goesTo(r)} now. Open it, and upload it only if it belongs here.`;
/** Where a save goes that another tab's older version kept, which didn't say: held until the person chooses. */
const UNKNOWN = "a repo that isn't known";
const hidden = (rel) => rel.split("/").some((seg) => seg.startsWith("."));
/** GitHub can't be reached: no connection (status 0) or GitHub itself is down. */
export const unreachable = (e) => e instanceof GitHubError && (e.status === 0 || e.status >= 500);

const BINARY = new RegExp("\\.(png|jpe?g|gif|webp|avif|bmp|ico|svg|pdf|zip|7z|rar|gz|tgz|bz2|xz|tar|jar|apk|dmg|iso|msi|exe|dll"
  + "|so|dylib|bin|wasm|class|pyc|mp3|m4a|aac|flac|wav|ogg|opus|mid|mp4|m4v|mov|webm|mkv|avi|wmv|ttf|otf|woff2?|eot"
  + "|docx?|xlsx?|xlsm|pptx?|odt|ods|odp|epub|psd|ai|sketch|fig|xcf|kra|blend|fbx|glb|sqlite|db|pck)$", "i");
/** Kept as soon as the vault syncs: text files under 1 MB. Images, PDFs and the rest are kept once they're opened. */
export const keptAtOnce = (e) => !BINARY.test(e.path) && (e.size ?? 0) < 1_000_000;

const enc = (text) => new TextEncoder().encode(text);
const dec = (bytes) => new TextDecoder("utf-8").decode(bytes);
const SEARCHED = /\.(md|markdown|txt|csv|tsv|base|json|ya?ml|canvas)$/i;

/**
 * What to do with each file, from GitHub's files (`remote`: path -> { sha, size }), the copy's (`local`: path -> sha)
 * and each file's base (`bases`: path -> the sha it last had from GitHub). Returns the sha the app sees for each file
 * (`shas`), the files changed on this device and not on GitHub (`changed`), the files to download (`download`), the
 * files gone from GitHub and unchanged here (`remove`), and the files the copy already has as GitHub does (`adopt`,
 * path -> sha: a clone's files, kept with no download).
 * `partial`: GitHub sent only part of its files, so one that isn't there isn't deleted: it's `unlisted`, and stays.
 */
export function plan(remote, local, bases, partial = false) {
  const shas = new Map();
  const changed = new Set();
  const download = [];
  const remove = [];
  const unlisted = [];
  const adopt = new Map();
  for (const [path, e] of remote) {
    const here = local.get(path);
    const base = bases.get(path);
    if (here === e.sha) {
      shas.set(path, e.sha);
      if (base !== e.sha) adopt.set(path, e.sha);
    } else if (here != null && here !== base) {
      // Changed here since GitHub's last version, or a clone's file of unknown age: never overwritten.
      shas.set(path, here);
      changed.add(path);
    } else {
      shas.set(path, e.sha);
      if (here != null || keptAtOnce({ ...e, path })) download.push(path);
    }
  }
  for (const [path, here] of local) {
    if (remote.has(path)) continue;
    if (bases.get(path) === here) (partial ? unlisted : remove).push(path);
    else {
      shas.set(path, here);
      changed.add(path);
    }
  }
  return { shas, changed, download, remove, unlisted, adopt, partial };
}

/** How many files of the copy are read and hashed at the same time, when their shas aren't known yet. */
export const HASH_AT_ONCE = 8;

/** Runs `fn` on every item, at most `n` at a time, and waits for all. */
export async function eachAtMost(items, n, fn) {
  let next = 0;
  const worker = async () => { while (next < items.length) await fn(items[next++]); };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
}

/** The sha cache ("path|mtime|size" -> sha) kept to the files the copy has now, so it doesn't grow forever. */
export function keptShas(cache, keys) {
  return new Map([...cache].filter(([key]) => keys.has(key)));
}

/** A kept { path: value } object after `change` has worked on it as a Map. */
export function changedList(kept, change) {
  const list = new Map(Object.entries(kept || {}));
  change(list);
  return Object.fromEntries(list);
}

/** How long a save that GitHub already has waits for the copy's disk. After that the disk goes on by itself. */
const DISK_WAIT = 5000;
/** How many saves that are done the device's record names. */
const SETTLED_KEPT = 200;

let persisted = false;
/** Asks the browser to keep this site's storage when it needs room, once. */
function persist() {
  if (persisted) return;
  persisted = true;
  try { navigator.storage?.persist?.().catch(() => {}); } catch { /* not offered */ }
}

const alike = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * Brings what another tab kept (`stored`) into `mine`, by what both had before (`was`). `pick(mine, stored, was, path)`
 * says what counts for a path the other tab changed (undefined: nothing). Returns the paths taken from the other tab.
 */
export function mergeKept(mine, stored, was, pick) {
  const taken = [];
  for (const path of new Set([...mine.keys(), ...stored.keys()])) {
    const m = mine.get(path), s = stored.get(path), w = was.get(path);
    if (alike(s, w) || alike(m, s)) continue;
    const next = pick(m, s, w, path);
    if (next === m) continue;
    if (next === undefined) mine.delete(path);
    else mine.set(path, next);
    taken.push(path);
  }
  return taken;
}

/**
 * For a note whose waiting save another tab changed: the text saved last stays in the queue. One that is missing there
 * goes only when it's `done`: uploaded, or settled by the person; else it stays, and the next upload asks GitHub. A
 * list can miss one for other reasons, such as a tab with an older version of the app that wrote its own list.
 */
export function mergeWaiting(mine, stored, was, done = false) {
  const same = (a, b) => a?.sha === b?.sha && a?.saved === b?.saved; // the same save, not only the same text
  if (!mine) return same(stored, was) ? undefined : stored;
  if (!stored) return same(mine, was) && done ? undefined : mine;
  // An older version of the app doesn't say when a text was saved: one that this one already goes on is no newer.
  if (alike(mine, was)) return !stored.saved && mine.saved && stored.sha !== mine.sha && mine.sent?.includes(stored.sha) ? mine : stored;
  const newer = (stored.saved ?? 0) > (mine.saved ?? 0) ? stored : mine, older = newer === mine ? stored : mine;
  // What either tab may have sent without an answer is ours, so it's no conflict when GitHub has it.
  const all = [...older.sent ?? [], ...newer.sent ?? []];
  if (all.length) newer.sent = [...new Set([...all.filter((x) => x !== newer.sha), ...all.filter((x) => x === newer.sha)])];
  newer.at = Math.min(newer.at, older.at);
  // Saved for two repos, or the person let one of the two go: the newer text can have the other in it, so they're asked.
  if (!older.to || sameName(older.to) !== sameName(newer.to ?? "")) newer.to = UNKNOWN;
  return newer;
}

/** Whether a copy's place is still there: a drive that's away, or a folder moved for a while, has none of its files. */
const stillThere = (r, files) => files.list(false, prefixOf(r)).then((list) => list.length > 0, () => false);

/** Leaving a copy would lose these saves ([{ path, sha }]), and the person hasn't agreed to that. */
export class UnsentError extends Error {
  /** `folder`: the name of the folder the copy is in, "" for the browser. */
  constructor(saves, folder = "") {
    super("Some notes in this copy aren't on GitHub yet.");
    this.saves = saves;
    this.folder = folder;
  }
}

export class Mirror {
  constructor() {
    this.deleted = new Map(); // repo id -> whether another tab did it: its notes were deleted, and nothing is kept again until the vault is opened anew
    this.repos = new Map(); // repo id -> state, below
    this.diskWait = DISK_WAIT;
    /** Called with a repo when what waits or what changed here moves on (the app redraws its marks). */
    this.onChange = null;
  }

  notify(r) {
    try { this.onChange?.(r); } catch { /* the app's business */ }
  }

  state(r) {
    if (!this.repos.has(r.id)) {
      this.repos.set(r.id, {
        files: undefined, // FolderFiles, BrowserFiles, or null (no copy this time)
        folder: "", // the folder's name, when it's a folder
        needsAllow: "", // the folder's name, while the browser waits for the person's OK
        bases: null, // path -> sha it last had from GitHub
        arrived: [], // [path, sha] pairs an earlier session was writing, until a load has looked at them
        turns: new Map(), // path -> the last step on that file, see turn()
        steps: 0, // how many files the app wrote or removed in this session, the `n` below
        seen: new Map(), // path -> { n, sha, up }: the last of those per file (`up`: GitHub got it from here)
        handled: [], // [path, sha] pairs on the kept arriving list that the next saved bases make needless
        syncedAt: null,
        revisions: new Map(), // path -> Map(local content hash -> original remote base)
        local: new Map(), // path -> sha, as last looked at
        shaCache: new Map(), // "path|mtime|size" -> sha, also kept on the device (`shas:` in meta)
        shasRead: false, // the kept shas are read once a session
        bySha: new Map(), // sha -> path, the files the copy has
        remote: new Map(), // path -> sha on GitHub, from the last tree
        remoteBySha: new Map(),
        changed: new Set(),
        offline: false,
        syncing: null,
        github: null, // the GitHub client last used, to upload with later
        remoteKnown: false, // `remote` comes from GitHub's tree this session
        partial: false, // GitHub sent only part of that tree: a file that isn't in `remote` may be there all the same
        pending: new Map(), // path -> { base, sha, at, message, state: "" | "conflict" | "gone", error, sent, saved, to }: saves waiting to upload (`sha`: the text saved; `saved`: when, last; `to`: the repo it was saved for; `sent`: shas GitHub may have got although no answer came)
        lastSaved: 0, // the latest `saved` of any save this tab made or saw, see stamp()
        flushing: null,
        kept: { bases: new Map(), pending: new Map() }, // as the device's record was last seen, to tell another tab's changes
        late: new Map(), // path -> { sha, opened }: a save the person was told failed, whose write had begun
      });
    }
    return this.repos.get(r.id);
  }

  /** Where the copy is; null when there's none this time (storage blocked, or a folder waiting for an OK). */
  async files(r) {
    if (this.deleted.has(r.id)) return null;
    const st = this.state(r);
    if (st.files !== undefined) return st.files;
    let files = null;
    try {
      await idb("meta", "readonly", (s) => s.count());
      const handle = await folderOf(mirrorId(r));
      if (handle) {
        st.folder = handle.name;
        // No answer from the browser counts as waiting for an OK: the vault still opens from GitHub.
        const ok = await folderPermission(handle);
        if (ok === "granted") files = new FolderFiles(handle);
        else st.needsAllow = handle.name;
      } else files = new BrowserFiles(mirrorId(r));
    } catch { /* storage blocked: GitHub only */ }
    st.files = files;
    return files;
  }

  /** What Settings and the note's line say: { where: "folder" | "browser" | "", folder, needsAllow, offline, syncedAt }. */
  info(r) {
    const st = this.state(r);
    const where = st.files instanceof FolderFiles ? "folder" : st.files instanceof BrowserFiles ? "browser" : st.needsAllow ? "folder" : "";
    return { where, folder: st.folder, needsAllow: st.needsAllow, offline: st.offline, syncedAt: st.syncedAt };
  }

  async load(r, files) {
    const st = this.state(r);
    if (!st.bases) {
      const meta = await this.readRecord(r).catch(() => null);
      const arriving = await this.readArriving(r).catch(() => null);
      if (!st.bases) { // two loads can start together
        st.bases = new Map(Object.entries(meta?.bases || {}));
        st.syncedAt = meta?.syncedAt ?? null;
        st.pending = new Map(Object.entries(meta?.pending || {}));
        this.seenRecord(st, meta);
        for (const p of st.pending.values()) p.to ??= goesTo(r); // kept by an older version, which didn't say
        st.arrived = Object.entries(arriving || {}).flatMap(([path, shas]) => shas.map((sha) => [path, sha]));
      }
    }
    // The shas worked out in earlier sessions, kept on the device by "path|mtime|size": only a file that changed (or
    // is new) is read and hashed again, so opening a big vault doesn't read every file each time.
    if (!st.shasRead) {
      const saved = await this.readShas(r).catch(() => null);
      for (const [key, sha] of Object.entries(saved || {})) if (!st.shaCache.has(key)) st.shaCache.set(key, sha);
      st.shasRead = true;
    }
    const began = st.steps;
    const list = (await files.list(false, prefixOf(r))).filter((f) => !hidden(f.path.slice(prefixOf(r).length)));
    const local = new Map(), unread = new Map();
    let hashed = 0;
    const keys = new Set();
    // A few at a time, not all at once: reading every file together could stall the browser and the disk.
    await eachAtMost(list, HASH_AT_ONCE, async (f) => {
      const key = `${f.path}|${f.mtime}|${f.size}`;
      keys.add(key);
      let sha = st.shaCache.get(key);
      if (!sha) {
        try {
          sha = await blobSha(await f.bytes());
        } catch {
          // Locked, or gone meanwhile: the rest of the copy still works. It counts as what was last known of it, and
          // every write looks at the file itself first.
          const known = st.local.get(f.path) ?? st.bases.get(f.path);
          if (known) unread.set(f.path, known);
          return;
        }
        st.shaCache.set(key, sha);
        hashed++;
      }
      local.set(f.path, sha);
    });
    // A download or a save may have gone on meanwhile: what it wrote is newer than this look.
    for (const [path, { n, sha }] of st.seen) {
      if (n <= began) continue;
      if (sha == null) local.delete(path);
      else local.set(path, sha);
    }
    st.local = local;
    st.bySha = new Map([...local].map(([path, sha]) => [sha, path]));
    // The app closed before it noted what it had downloaded: a file that is exactly a version GitHub sent is GitHub's.
    for (const [path, sha] of st.arrived) if (!st.pending.has(path) && st.local.get(path) === sha) st.bases.set(path, sha);
    for (const [path, sha] of unread) if (!st.local.has(path)) st.local.set(path, sha);
    st.handled.push(...st.arrived.splice(0));
    const kept = keptShas(st.shaCache, keys);
    if (this.live(r, st) && (hashed || kept.size !== st.shaCache.size)) {
      st.shaCache = kept;
      await this.saveShas(r, Object.fromEntries(kept)).catch(() => {});
    }
    st.lastLoad = { files: list.length, hashed };
  }

  /** The shas kept on the device from earlier sessions ({ "path|mtime|size": sha }), or null. */
  readShas(r) {
    return idb("meta", "readonly", (s) => s.get(`shas:${mirrorId(r)}`));
  }

  saveShas(r, shas) {
    return idb("meta", "readwrite", (s) => s.put(shas, `shas:${mirrorId(r)}`));
  }

  /**
   * Runs the app's steps on one file (look at it, then write or remove it) one after another, so a download and a
   * save never mix. `fn` must not take another turn on the same file.
   */
  turn(r, path, fn) {
    const { turns } = this.state(r);
    const run = (turns.get(path) ?? Promise.resolve()).then(fn);
    const last = run.catch(() => {}).then(() => { if (turns.get(path) === last) turns.delete(path); });
    turns.set(path, last);
    return run;
  }

  /** The sha of a file as it is on the device right now, or null when it isn't there. */
  async shaHere(files, path) {
    try {
      return await blobSha(await files.read(path));
    } catch (e) {
      if (e?.status === 404 || e?.name === "NotFoundError") return null;
      throw e;
    }
  }

  /** Whether `st` is still this vault's state: picking another place for the copy starts a new one (reset()). */
  live(r, st) {
    return this.repos.get(r.id) === st;
  }

  /**
   * The copy has this version of a file now (null: none). A load that began earlier keeps this over its own look.
   * `up`: GitHub has it from here too, so a list or a version asked for earlier is older.
   */
  has(st, path, sha, up = false) {
    st.seen.set(path, { n: ++st.steps, sha, up });
    if (sha == null) st.local.delete(path);
    else {
      st.local.set(path, sha);
      st.bySha.set(sha, path);
      if (up) this.comesFrom(st, path, sha, sha);
    }
  }

  /** What the device keeps about a copy between sessions ({ bases, syncedAt, pending }), or null. */
  readRecord(r) {
    return idb("meta", "readonly", (s) => s.get(`bases:${mirrorId(r)}`));
  }

  /**
   * Changes the record in one step (`change` gets it, and returns the new one), so two tabs don't undo each other's.
   * Done only once the disk has it: a full one can still refuse after the request itself went well.
   */
  changeRecord(r, change) {
    const key = `bases:${mirrorId(r)}`;
    return idb("meta", "readwrite", (s) => {
      const step = {}, get = s.get(key), tx = s.transaction;
      get.onsuccess = () => {
        try { s.put(change(get.result), key); } catch (e) { step.error = e; tx.abort(); }
      };
      tx.oncomplete = () => step.onsuccess();
      tx.onabort = () => { step.error ??= tx.error; step.onerror(); };
      return step;
    });
  }

  /** Remembers the record as it is on the device now. */
  seenRecord(st, record) {
    const { bases, pending } = structuredClone({ bases: record?.bases ?? {}, pending: record?.pending ?? {} });
    st.kept = { bases: new Map(Object.entries(bases)), pending: new Map(Object.entries(pending)) };
    for (const p of [...st.kept.pending.values(), ...Object.values(record?.settled ?? {})]) if (p.saved > st.lastSaved) st.lastSaved = p.saved;
  }

  /**
   * When a save is made (`saved`), always later than the saves known before it, also those that are done: tabs tell two
   * saves of the same text apart by it, and which is newer. The clock alone can give the same time twice, or go back.
   */
  stamp(st) {
    st.lastSaved = Math.max(Date.now(), st.lastSaved + 1);
    return st.lastSaved;
  }

  /** Takes in what another tab on this vault changed in the record since it was last seen: its saves, and its uploads. */
  mergeRecord(r, st, given) {
    const record = structuredClone(given); // what is taken from it is changed below; `given` is what the device has
    const stored = { bases: new Map(Object.entries(record?.bases ?? {})), pending: new Map(Object.entries(record?.pending ?? {})) };
    // GitHub had the other tab's versions, and the files are those: a list asked for earlier is older.
    for (const path of mergeKept(st.bases, stored.bases, st.kept.bases, (m, s, w) => (alike(m, w) ? s : m))) {
      const sha = st.bases.get(path);
      if (!sha || stored.pending.has(path) || st.pending.has(path)) continue;
      st.remote.set(path, sha);
      this.has(st, path, sha, true);
    }
    const done = (path) => {
      const p = st.pending.get(path), settled = Object.hasOwn(record?.settled ?? {}, path) ? record.settled[path] : null;
      // A later save that is done was made on top of this one, in the same file.
      if (p && settled && (settled.saved > p.saved || (settled.sha === p.sha && settled.saved === p.saved))) return true;
      return !!p?.sha && stored.bases.get(path) === p.sha && !p.sent?.some((x) => x !== p.sha);
    };
    for (const path of mergeKept(st.pending, stored.pending, st.kept.pending, (m, s, w, path) => mergeWaiting(m, s, w, done(path)))) {
      if (st.pending.has(path)) {
        st.pending.get(path).to ??= UNKNOWN;
        st.changed.add(path);
      } else st.changed.delete(path);
    }
    // What this tab knows of GitHub may be older than another tab's saves: it's asked again before the next upload.
    if ([...new Set([...st.kept.pending.keys(), ...stored.pending.keys()])].some((path) => !alike(st.kept.pending.get(path), stored.pending.get(path)))) st.remoteKnown = false;
    if (record?.syncedAt > (st.syncedAt ?? 0)) st.syncedAt = record.syncedAt;
    this.seenRecord(st, given);
  }

  /** Reads what other tabs kept meanwhile; when it can't be read, this tab goes on with what it knows. */
  async catchUp(r) {
    const st = this.state(r);
    if (!st.bases) return; // not read yet: load() does
    let record;
    try { record = await this.readRecord(r); } catch { return; }
    if (this.live(r, st)) this.mergeRecord(r, st, record);
  }

  async saveBases(r) {
    const st = this.state(r);
    const handled = st.handled;
    st.handled = [];
    try {
      let next;
      await this.changeRecord(r, (record) => {
        this.mergeRecord(r, st, record);
        // The saves that are done are named, so another tab that still has one in its queue lets it go too.
        const settled = new Map(Object.entries(record?.settled ?? {}));
        for (const [path, p] of Object.entries(record?.pending ?? {})) {
          if (st.pending.has(path)) continue;
          settled.delete(path);
          settled.set(path, { sha: p.sha, saved: p.saved });
        }
        next = structuredClone({ settled: Object.fromEntries([...settled].slice(-SETTLED_KEPT)), bases: Object.fromEntries(st.bases), syncedAt: st.syncedAt, pending: Object.fromEntries(st.pending) });
        return next;
      });
      this.seenRecord(st, next);
    } catch {
      st.handled.push(...handled);
      return;
    }
    if (handled.length) await this.arrived(r, handled);
  }

  /**
   * GitHub's versions being written into the copy ({ path: [sha, ...] }), noted before the files are. The bases are
   * only saved when a download is done; if the app closes before that, the next open knows these files by this list.
   */
  readArriving(r) {
    return idb("meta", "readonly", (s) => s.get(`arriving:${mirrorId(r)}`));
  }

  /** Changes the list in one step (`change` gets a Map), so two tabs on one vault don't undo each other's. */
  changeArriving(r, change) {
    const key = `arriving:${mirrorId(r)}`;
    return idb("meta", "readwrite", (s) => {
      const req = s.get(key);
      req.addEventListener("success", () => s.put(changedList(req.result, change), key));
      return req;
    });
  }

  /** Notes versions about to be written, as [path, sha] pairs. */
  arriving(r, pairs) {
    return this.changeArriving(r, (list) => {
      for (const [path, sha] of pairs) if (!list.get(path)?.includes(sha)) list.set(path, [...(list.get(path) ?? []), sha]);
    }).catch(() => {});
  }

  /**
   * Takes versions off the list once the bases are saved, so an old one put back on the disk later still counts as a
   * change made here. Another tab's own are left.
   */
  arrived(r, pairs) {
    return this.changeArriving(r, (list) => {
      for (const [path, sha] of pairs) {
        const left = (list.get(path) ?? []).filter((x) => x !== sha);
        if (left.length) list.set(path, left);
        else list.delete(path);
      }
    }).catch(() => {});
  }

  /** GitHub's tree with the copy's changes in it; with no connection, the copy's own tree (`offline: true`). */
  async tree(github, r, ref, { readOnly = false, current = () => true } = {}) {
    const st = this.state(r);
    const files = await this.files(r);
    if (!files) return github.tree(r, ref);
    const again = () => this.tree(github, r, ref, { readOnly, current }); // the copy moved to another place meanwhile
    if (!this.live(r, st)) return again();
    st.github = github;
    await this.catchUp(r); // before GitHub is asked, so its list isn't older than what other tabs saved
    const asked = st.steps;
    let data;
    try {
      data = await github.tree(r, ref);
    } catch (e) {
      if (!unreachable(e)) throw e;
      try { await this.load(r, files); } catch { throw e; }
      if (!st.local.size) throw e;
      st.offline = true;
      st.changed = new Set([...st.local].filter(([p, sha]) => st.bases.get(p) !== sha).map(([p]) => p));
      return {
        tree: [...st.local].map(([path, sha]) => ({ path, type: "blob", sha })), truncated: false,
        offline: true, syncedAt: st.syncedAt, changed: st.changed,
      };
    }
    if (!this.live(r, st)) return again();
    st.offline = false;
    try {
      await this.load(r, files);
    } catch {
      // The copy can't be read (a folder that went away): GitHub as it is, with no copy this time.
      st.files = null;
      return data;
    }
    if (!this.live(r, st)) return again();
    const prefix = prefixOf(r);
    const remote = new Map(data.tree
      .filter((e) => e.type === "blob" && e.path.startsWith(prefix) && !hidden(e.path.slice(prefix.length)))
      .map((e) => [e.path, e]));
    // Saved from here since GitHub was asked: its list may be from before that.
    const added = [], moved = new Set();
    for (const [path, { n, sha, up }] of st.seen) {
      if (!up || n <= asked) continue;
      if (sha == null) { remote.delete(path); moved.add(path); continue; }
      if (!remote.has(path)) added.push({ path, type: "blob", sha });
      remote.set(path, { ...remote.get(path), path, type: "blob", sha });
    }
    // A save that waits is a change even when its text is GitHub's older one: an undo of a save that got no answer.
    const p = plan(remote, st.local, new Map([...st.bases].filter(([path]) => !st.pending.has(path))), !!data.truncated);
    st.remote = new Map([...remote].map(([path, e]) => [path, e.sha]));
    st.remoteKnown = true;
    st.partial = !!data.truncated;
    st.remoteBySha = new Map([...remote].map(([path, e]) => [e.sha, path]));
    st.changed = p.changed;
    if (!readOnly) for (const [path, sha] of p.adopt) st.bases.set(path, sha);
    const tree = data.tree.filter((e) => !moved.has(e.path)).map((e) => (p.shas.has(e.path) ? { ...e, sha: p.shas.get(e.path) } : e));
    tree.push(...added.map((e) => ({ ...e, sha: p.shas.get(e.path) })));
    for (const path of p.changed) if (!remote.has(path)) tree.push({ path, type: "blob", sha: p.shas.get(path) });
    for (const path of p.unlisted) tree.push({ path, type: "blob", sha: st.local.get(path) });
    // A combined overview must never start downloads, removals or queued uploads at its sources.
    if (!readOnly && current()) st.syncing = this.sync(github, r, files, p, remote).catch(() => {}).then(() => this.flush(r)).catch(() => {});
    return { ...data, tree, changed: p.changed, syncedAt: st.syncedAt };
  }

  /** Brings the copy up to GitHub's tree in the background: downloads, removals, and the bases saved. */
  async sync(github, r, files, p, remote) {
    const st = this.state(r);
    persist();
    for (const path of p.remove) {
      await this.turn(r, path, async () => {
        if (!this.live(r, st) || st.remote.has(path) || st.pending.has(path)) return; // saved again from here meanwhile
        const here = await this.shaHere(files, path);
        if (here != null && here !== st.bases.get(path)) return this.changedHere(r, path);
        if (here != null) await files.remove(path);
        st.bases.delete(path);
        this.has(st, path, null);
      }).catch(() => {});
    }
    if (!this.live(r, st)) return;
    if (p.download.length) await this.arriving(r, p.download.map((path) => [path, remote.get(path).sha]));
    const texts = await this.fetchTexts(github, r, p.download.filter((path) => keptAtOnce(remote.get(path))));
    for (const path of p.download) {
      const sha = remote.get(path).sha;
      let bytes = texts.has(path) ? enc(texts.get(path)) : null;
      if (!bytes || (await blobSha(bytes)) !== sha) {
        try { bytes = new Uint8Array(await (await github.readBlob(r, sha)).arrayBuffer()); } catch { continue; }
      }
      if (!this.live(r, st)) return;
      await this.keep(r, files, path, sha, bytes, { noted: true, st });
    }
    if (!this.live(r, st)) return;
    if (!p.partial) for (const path of [...st.bases.keys()]) if (!remote.has(path) && !st.local.has(path)) st.bases.delete(path);
    for (const path of p.download) st.handled.push([path, remote.get(path).sha]);
    st.syncedAt = Date.now();
    await this.saveBases(r);
  }

  /** Many text files by sha: up to 100 per GraphQL request; what doesn't come is read one by one later. */
  async fetchTexts(github, r, paths) {
    const st = this.state(r);
    const out = new Map();
    for (let i = 0; i < paths.length && this.live(r, st); i += 100) {
      const batch = paths.slice(i, i + 100);
      const fields = batch.map((p, n) => `b${n}: object(oid: "${st.remote.get(p)}") { ... on Blob { text isBinary } }`).join("\n");
      try {
        const data = await github.graphql(`query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) {\n${fields}\n} }`,
          { owner: r.owner, name: r.repo });
        batch.forEach((p, n) => {
          const blob = data.repository?.[`b${n}`];
          if (blob && !blob.isBinary && blob.text != null) out.set(p, blob.text);
        });
      } catch (e) {
        if (unreachable(e)) break;
      }
    }
    return out;
  }

  /**
   * Another tool changed a file since the vault was read: it's marked, and left as it is. What the app last knew of
   * the file (`local`) stays too, so a save of a note opened before that still sees the difference (written()).
   */
  changedHere(r, path) {
    const st = this.state(r);
    if (st.changed.has(path)) return;
    st.changed.add(path);
    this.notify(r);
  }

  /**
   * Writes GitHub's version of a file into the copy, unless the file there changed since its base. It looks at the
   * file itself right before: another tool may have changed it since the vault was read. `noted`: it's on the
   * arriving list already. `st` and `since`: the vault's state and its `steps` when GitHub was asked for this version.
   */
  async keep(r, files, path, sha, bytes, { noted = false, st = this.state(r), since = st.steps } = {}) {
    if (!this.inVault(r, path)) return;
    await this.turn(r, path, async () => {
      if (!this.live(r, st)) return; // these files aren't the copy any more
      const last = st.seen.get(path);
      // A save, or a newer look at GitHub, went ahead of this version.
      if (noted ? st.remote.get(path) !== sha : last?.up && last.n > since) return;
      const here = await this.shaHere(files, path);
      if (here != null && here !== sha && (here !== st.bases.get(path) || st.pending.has(path))) return this.changedHere(r, path);
      if (here !== sha) {
        const note = !noted;
        if (note) this.arriving(r, [[path, sha]]); // asked for before the write, with no need to wait for it
        try {
          await files.write(path, bytes);
        } finally {
          if (note) st.handled.push([path, sha]);
        }
      }
      st.bases.set(path, sha);
      this.has(st, path, sha);
    }).catch(() => {}); // the next sync tries again
  }

  /** Notes which GitHub version a version of a file comes from (null: none). A version GitHub has comes from itself. */
  comesFrom(st, path, sha, base) {
    if (!st.revisions.has(path)) st.revisions.set(path, new Map());
    const versions = st.revisions.get(path);
    if (sha === base || !versions.has(sha)) versions.set(sha, base ?? null);
  }

  /** The copy's text and immutable content hash; its remote upload base is tracked separately. */
  async readHere(r, files, path) {
    const st = this.state(r);
    for (let attempt = 0; ; attempt++) {
      const base = st.bases.get(path) ?? null;
      const bytes = await files.read(path), sha = await blobSha(bytes);
      if (!attempt && sha !== st.local.get(path)) await this.catchUp(r); // another tab may have saved it, or a tool
      // A download or a save came in between: the text may be the older one, so it's read again. A text never gets a
      // newer version as its base, or saving it would replace that one unseen.
      if ((st.bases.get(path) ?? null) !== base && attempt < 3) continue;
      const waits = st.pending.get(path);
      this.comesFrom(st, path, sha, sha === st.remote.get(path) ? sha : waits?.sha === sha ? waits.base : base);
      st.bySha.set(sha, path); // so its bytes can be had, also when a tool changed it since the copy was read
      return { text: decodeFile(bytes, sha), sha };
    }
  }

  /**
   * A file's text. From the copy when it has GitHub's version, or the file changed here, or GitHub can't be reached;
   * else from GitHub, and kept. `{ fresh: true }` always asks GitHub (the merge view needs GitHub's own version).
   */
  async readText(github, r, path, opts = {}) {
    const files = await this.files(r);
    if (!files) return github.readText(r, path);
    const st = this.state(r);
    if (!opts.fresh) {
      if (st.offline || st.changed.has(path)) return this.readHere(r, files, path);
      const sha = st.remote.get(path);
      if (sha && st.local.get(path) === sha) {
        try {
          return await this.readHere(r, files, path);
        } catch { /* read it from GitHub */ }
      }
    }
    const since = st.steps;
    try {
      const res = await github.readText(r, path);
      this.comesFrom(st, path, res.sha, res.sha);
      if (!opts.readOnly) this.keepRead(github, r, files, path, res, { st, since }).catch(() => {});
      return res;
    } catch (e) {
      if (!unreachable(e) || opts.fresh || !st.local.has(path)) throw e;
      st.offline = true;
      return this.readHere(r, files, path);
    }
  }

  /**
   * GitHub's own bytes of a file that was read as text. Its text gives them back, unless it isn't text, or starts with
   * a byte order mark: then they're downloaded, so the copy never gets a file that differs from GitHub's.
   */
  async exactBytes(github, r, text, sha) {
    const bytes = enc(text);
    return await blobSha(bytes) === sha ? bytes : new Uint8Array(await (await github.readBlob(r, sha)).arrayBuffer());
  }

  /** Keeps a file that was read as text. One that isn't text, and is kept already, isn't downloaded again. */
  async keepRead(github, r, files, path, { text, sha }, at) {
    if (await blobSha(text) !== sha && at.st.local.get(path) === sha && at.st.bases.get(path) === sha) return;
    await this.keep(r, files, path, sha, await this.exactBytes(github, r, text, sha), at);
  }

  async bytesBySha(github, r, sha) {
    const files = await this.files(r);
    const st = this.state(r);
    const here = files && st.bySha.get(sha);
    if (here) {
      try { return await files.read(here); } catch { /* read it from GitHub */ }
    }
    const since = st.steps;
    const bytes = new Uint8Array(await (await github.readBlob(r, sha)).arrayBuffer());
    const path = st.remoteBySha.get(sha);
    if (files && path) this.keep(r, files, path, sha, bytes, { st, since }).catch(() => {});
    return bytes;
  }

  async readBlob(github, r, sha) {
    return new Blob([await this.bytesBySha(github, r, sha)]);
  }

  async readBlobText(github, r, sha) {
    const bytes = await this.bytesBySha(github, r, sha);
    return decodeFile(bytes, await blobSha(bytes)); // a tool can have changed the copy's file: then it's another version
  }

  /** Waits for a step on the copy's disk, but not for ever: resolves to `late` when the disk doesn't answer in time. */
  async inTime(step, late) {
    let timer;
    const waited = new Promise((resolve) => { timer = setTimeout(resolve, this.diskWait, late); });
    try {
      return await Promise.race([step, waited]);
    } finally {
      clearTimeout(timer);
    }
  }

  /** The GitHub version a version of this file comes from: itself, or what a text saved here was based on. */
  baseOf(r, path, sha) {
    const st = this.state(r), versions = st.revisions.get(path);
    return sha && st.bases?.get(path) === sha ? sha : versions?.has(sha) ? versions.get(sha) : sha;
  }

  /** The text that a save made from `opened` still wrote after the person was told it failed: theirs, so replaceable. */
  lateSave(st, path, opened) {
    const late = st.late.get(path);
    return late && late.opened === (opened ?? null) ? late.sha : undefined;
  }

  /** GitHub has this version now. Known before the disk answers, so an older file here isn't shown as GitHub's. */
  accepted(r, path, sha) {
    if (!sha || !this.inVault(r, path)) return;
    const st = this.state(r);
    st.remote.set(path, sha);
    this.comesFrom(st, path, sha, sha);
  }

  /**
   * After a save on GitHub: the copy gets the same file. `opened` is the version the saved text was made from. A file
   * that is neither that nor GitHub's last version has another tool's text: it stays, marked as not on GitHub.
   */
  async written(r, path, text, sha, opened = null) {
    const files = await this.files(r);
    if (!files) return;
    const st = this.state(r);
    if (!this.inVault(r, path)) return;
    const bytes = typeof text === "string" ? enc(text) : text;
    await this.turn(r, path, async () => {
      if (!this.live(r, st)) return; // these files aren't the copy any more
      // The sha of what was saved, as git gives it (GitHub's is the same): if GitHub ends up with something else,
      // the next sync brings that, since this copy then simply looks behind.
      const local = await blobSha(bytes);
      // The save that waited is on GitHub now, as part of this one, whatever happens to the file.
      const late = this.lateSave(st, path, opened);
      const sent = () => {
        const waits = st.pending.get(path)?.sha;
        if (waits && [opened, late].includes(waits)) st.pending.delete(path);
      };
      let now;
      try { now = await this.shaHere(files, path); } catch { return sent(); } // can't tell what's there: left alone
      if (now != null && ![opened, late, st.bases.get(path), local].includes(now)) {
        sent();
        st.changed.add(path);
        return;
      }
      if (now !== local) try { await files.write(path, bytes); } catch { return sent(); }
      st.bases.set(path, local);
      this.has(st, path, local, true);
      if (!sha || st.remote.get(path) === sha) st.remote.set(path, local); // unless a newer version is known by now
      st.changed.delete(path);
      st.pending.delete(path);
    });
    await this.saveBases(r);
    this.notify(r);
  }

  /** Inside the vault's folder, and not hidden: the files the copy keeps. */
  inVault(r, path) {
    const prefix = prefixOf(r);
    return path.startsWith(prefix) && !hidden(path.slice(prefix.length));
  }

  /** Refuses a file that is neither the version `base` nor one of `alsoFine`. Check bytes, not timestamps: external tools can preserve both size and modification time. */
  async checkLocal(r, files, path, base, ...alsoFine) {
    let current = null;
    try { current = await blobSha(await files.read(path)); } catch (e) { if (e.status !== 404) throw e; }
    const expected = base ?? null;
    if (current !== expected && !alsoFine.includes(current)) throw Object.assign(new GitHubError(409,
      path + " changed on this device since it was opened. Your draft is kept; copy it before reloading the current folder version."), { paths: [path], onDevice: true });
  }

  /**
   * Keeps a save in the copy to upload later (GitHub can't be reached): the file is written, and the save waits
   * with the sha it was based on (the first one, if it waited already), its time and its commit message. `combined`:
   * the text has GitHub's version `base` in it, so it's based on that from now on.
   */
  async wait(r, files, path, text, base, message, revision = base, combined = false) {
    const st = this.state(r);
    let late = false;
    const inPlace = () => {
      if (late || !this.live(r, st)) throw new GitHubError(423, "This vault's copy moved or didn't answer. Your draft is kept; save again.");
    };
    // All in one turn: an upload of an earlier save that ends meanwhile sees the file and what waits together.
    const step = this.turn(r, path, async () => {
      inPlace();
      await this.catchUp(r); // another tab may have saved while GitHub was asked
      inPlace();
      this.notHeld(r, path);
      const wroteLate = this.lateSave(st, path, revision);
      await this.checkLocal(r, files, path, revision, combined ? base : revision, wroteLate);
      const bytes = enc(text);
      const sha = await blobSha(bytes);
      inPlace();
      st.late.set(path, { sha, opened: revision ?? null });
      await files.write(path, bytes);
      this.has(st, path, sha);
      st.changed.add(path);
      const before = st.pending.get(path);
      // The version opened may have been uploaded since the save began: then it's GitHub's now.
      // A waiting text that isn't the one opened has left the copy (uploaded, or replaced, in another tab).
      const goesOn = before && (!before.sha || before.sha === revision || before.sha === wroteLate);
      const from = combined ? base : goesOn ? before.base : revision && st.bases.get(path) === revision ? revision : base;
      if (!st.revisions.has(path)) st.revisions.set(path, new Map());
      st.revisions.get(path).set(sha, from ?? null); // also when an older entry says otherwise
      // Saved again before it went: one commit, with each different message (a claim, then an edit) kept.
      const said = before && !before.message.split("; ").includes(message) ? `${before.message}; ${message}` : before?.message ?? message;
      // Every save waits because an upload got no answer, and GitHub may have it all the same.
      st.pending.set(path, { base: from ?? null, sha, at: before?.at ?? Date.now(), message: said, state: "", to: goesTo(r), saved: this.stamp(st), sent: [...(before?.sent ?? []).filter((x) => x !== sha), sha] });
      return sha;
    });
    const sha = await this.inTime(step, null);
    if (sha == null) {
      late = true; // not written any more when the disk answers after all, unless the write had begun: then it waits
      step.then(async () => {
        await this.saveBases(r);
        this.notify(r);
      }).catch(() => {});
      inPlace();
    }
    st.late.delete(path);
    st.offline = true;
    await this.saveBases(r);
    this.notify(r);
    return sha;
  }

  /**
   * Saves a text made from the version `sha`. `opened`: the version the person opened, when the text was combined
   * with GitHub's version `sha` since: the copy's file is still the opened one then.
   */
  async writeText(github, r, path, text, sha, message, opened = sha) {
    await this.catchUp(r); // another tab may have saved it for another repo
    this.notHeld(r, path);
    const combined = opened !== sha;
    const base = combined ? sha : this.baseOf(r, path, sha);
    let res;
    try {
      res = await this.send(github, r, path, text, base, message, this.sentUpTo(r, path, opened));
    } catch (e) {
      const files = unreachable(e) && this.inVault(r, path) && (await this.files(r));
      if (!files) throw e;
      return { sha: await this.wait(r, files, path, text, base, message, opened, combined), commit: null, parent: null, waiting: true };
    }
    this.accepted(r, path, res.sha);
    await this.inTime(this.written(r, path, text, res.sha, opened).catch(() => {}));
    return res;
  }

  /**
   * Uploads a text. When GitHub refuses it because the note changed there, it's no conflict if what GitHub has is this
   * same text, or one of `sent`, which it goes on: a save of ours it got without the answer reaching us, or, for a
   * waiting save, the version it's based on (another commit came at the same moment). `still`: whether this text is
   * still the one to upload, asked again before the second try.
   */
  async send(github, r, path, text, base, message, sent = [], still = () => true) {
    try {
      return await github.writeText(r, path, text, base, message);
    } catch (e) {
      const own = await blobSha(text);
      const sha = await this.sentThere(github, r, path, [...sent, own], e);
      if (!still()) throw e;
      if (sha === own) return { sha, commit: null, parent: null };
      return github.writeText(r, path, text, sha, message);
    }
  }

  /** Which of the versions `sent` GitHub has now, after it refused with `e`; throws `e` when none. */
  async sentThere(github, r, path, sent, e) {
    if (!e.isConflict || !sent.length) throw e; // a batch can have none
    const { sha } = await github.readText(r, path).catch((late) => { throw unreachable(late) ? late : e; });
    if (!sent.includes(sha)) {
      this.state(r).remote.set(path, sha); // so a refused save isn't tried again until GitHub changes
      throw e;
    }
    return sha;
  }

  /** The saves without an answer that a text made from the version `opened` has in it: that one and those before. */
  sentUpTo(r, path, opened) {
    const sent = this.state(r).pending.get(path)?.sent ?? [];
    return sent.slice(0, sent.indexOf(opened) + 1);
  }

  /** Upload the attachment online first, then keep a local copy of its exact bytes. */
  async writeBytes(github, r, path, bytes, message) {
    const res = await github.writeBytes(r, path, bytes, message);
    this.accepted(r, path, res.sha);
    await this.inTime(this.written(r, path, bytes, res.sha).catch(() => {}));
    return res;
  }

  async commitFiles(github, r, list, message) {
    await this.catchUp(r);
    for (const f of list) this.notHeld(r, f.path);
    let res;
    try {
      // GitHub knows its own versions: a text that came from the copy is checked by the one it's based on.
      const send = (there = new Map()) => github.commitFiles(r, list.map((f) => (f.sha ? { ...f, sha: there.get(f.path) ?? this.baseOf(r, f.path, f.sha) } : f)), message);
      res = await send().catch(async (e) => {
        if (!e.paths?.length) throw e;
        const there = new Map(); // refused only for saves of ours that GitHub got without an answer: on those, then
        for (const path of e.paths) there.set(path, await this.sentThere(github, r, path, this.sentUpTo(r, path, list.find((f) => f.path === path)?.sha), e));
        return send(there);
      });
    } catch (e) {
      const files = unreachable(e) && list.every((f) => this.inVault(r, f.path)) && (await this.files(r));
      if (!files) throw e;
      const shas = {};
      // Older batch callers omit revisions: check the latest tree's local version in that case.
      // Explicit revisions retain stronger protection across background reads and refreshes.
      const revisions = list.map((f) => f.sha !== undefined ? f.sha : this.state(r).local.get(f.path) ?? null);
      const checked = await this.inTime((async () => {
        for (let i = 0; i < list.length; i++) await this.checkLocal(r, files, list[i].path, revisions[i]);
        return true;
      })(), false);
      if (!checked) throw new GitHubError(423, "This vault's copy didn't answer, so nothing was saved. Try again.");
      for (let i = 0; i < list.length; i++) {
        const f = list[i];
        shas[f.path] = await this.wait(r, files, f.path, f.text, this.state(r).bases.get(f.path) ?? null, message, revisions[i]);
      }
      return { commit: null, parent: null, shas, waiting: true };
    }
    for (const f of list) this.accepted(r, f.path, res.shas?.[f.path]);
    await this.inTime((async () => {
      for (const f of list) await this.written(r, f.path, f.text, res.shas?.[f.path], f.sha).catch(() => {});
    })());
    return res;
  }

  /**
   * Moves a file on GitHub, and then in the copy. It never waits for a connection: a move made on an old list could
   * undo what others did since. A file that waits to upload, or that another tool changed here, goes to GitHub first.
   */
  async moveFile(github, r, move, message) {
    const { from, to, sha, text = null, files: list = [] } = move;
    await this.catchUp(r);
    const files = await this.files(r), known = [{ path: from, sha }, { path: to, sha: null }, ...list];
    for (const { path } of known) {
      this.notHeld(r, path);
      if (this.status(r, path)) throw new GitHubError(423, `${path} has changes on this device that aren't on GitHub yet. Upload them first.`);
    }
    let bytes = null;
    if (files) {
      const checked = await this.inTime((async () => {
        for (const f of known) if (this.inVault(r, f.path)) await this.checkLocal(r, files, f.path, f.sha, null, this.state(r).bases.get(f.path)); // not downloaded yet, or an older version of GitHub's
        bytes = text ?? await files.read(from).catch(() => null);
        if (text === null && bytes && (await blobSha(bytes)) !== sha) bytes = null;
        return true;
      })(), false);
      if (!checked) throw new GitHubError(423, "This vault's copy didn't answer, so nothing was moved. Try again.");
    }
    const res = await github.moveFile(r, move, message);
    const st = this.state(r);
    st.remote.delete(from);
    if (st.remoteBySha.get(sha) === from) st.remoteBySha.delete(sha);
    st.remoteBySha.set(res.shas[to], to);
    for (const f of known.slice(1)) this.accepted(r, f.path, res.shas[f.path]);
    if (files) await this.inTime((async () => {
      if (bytes !== null) await this.written(r, to, bytes, res.shas[to]).catch(() => {}); // else the next sync brings it
      for (const f of list) await this.written(r, f.path, f.text, res.shas[f.path], f.sha).catch(() => {});
      await this.turn(r, from, async () => {
        if (!this.live(r, st)) return;
        const here = await this.shaHere(files, from);
        if (here != null && here !== sha && here !== st.bases.get(from)) return this.changedHere(r, from); // another tool wrote it just now: it stays
        if (here != null) await files.remove(from);
        st.bases.delete(from);
        this.has(st, from, null, true);
      }).catch(() => {});
      await this.saveBases(r);
      this.notify(r);
    })());
    return res;
  }

  // ---- saves waiting to upload ----

  /** The repo a file's waiting save was made for, when this vault's settings name another one now; else "". */
  heldFor(r, path) {
    return heldFor(r, this.state(r).pending.get(path));
  }

  /**
   * The person wants a held save here after all: the text `sha` they were asked about, not one saved since. That is
   * the text that waits, or what another tool made of it, when that is what the file has now.
   */
  async release(r, path, sha) {
    const files = await this.files(r), p = this.state(r).pending.get(path);
    if (!p || !sha) return;
    if (p.sha === sha || (files && await this.inTime(this.shaHere(files, path).catch(() => null), null) === sha)) p.to = goesTo(r);
  }

  /** An edit (a status, a tick in a list) must not take a held text along to the other repo. */
  notHeld(r, path) {
    const p = this.state(r).pending.get(path);
    if (heldFor(r, p)) throw new GitHubError(423, `${path} waits to upload. ${heldText(r, p)}`);
  }

  /**
   * Uploads the saves that wait, the oldest first, each as its own commit with the sha it was based on. GitHub
   * refuses one whose note changed there meanwhile ("conflict": the app shows both versions) and one whose note
   * is gone ("gone": it offers to save it as a new note); both keep waiting, nothing is dropped. Stops when
   * GitHub can't be reached. Resolves to { uploaded, waiting }.
   */
  flush(r) {
    const st = this.state(r);
    st.flushing ??= (async () => {
      const files = await this.files(r);
      const github = st.github;
      let uploaded = 0;
      if (!files || !github) return { uploaded, waiting: st.pending.size };
      if (!st.bases) await this.load(r, files);
      else await this.catchUp(r); // another tab may have saved, or uploaded, meanwhile
      // Never to another repo than the one it was saved for, unless the person uploads it there (upload()).
      const elsewhere = (p) => heldFor(r, p);
      for (const p of st.pending.values()) if (elsewhere(p)) p.error = heldText(r, p);
      // A conflict that is none any more: GitHub has this same text by now, or the version it's based on again.
      for (const [path, p] of [...st.pending]) {
        if (!p.state || !st.remoteKnown) continue;
        if (p.state === "gone" && st.partial && !st.remote.has(path)) { p.state = ""; continue; } // only GitHub knows: it's asked below
        const there = st.remote.get(path) ?? null;
        const here = await this.inTime(this.shaHere(files, path).catch(() => null), null);
        if ((p.sha && [p.sha, p.base].includes(there)) || (here && here === there)) p.state = "";
      }
      const list = [...st.pending].filter(([, p]) => !p.state && !elsewhere(p)).sort((a, b) => a[1].at - b[1].at).map(([path]) => path);
      // What the person chose to upload is the file as it is now, whatever another tool writes before it goes.
      for (const path of list) {
        const p = st.pending.get(path);
        if (p && !p.sha) p.sha = (await this.inTime(this.shaHere(files, path).catch(() => null), null)) ?? undefined;
      }
      if (list.length && !st.remoteKnown) {
        try {
          const data = await github.tree(r, r.branch);
          st.remote = new Map(data.tree.filter((e) => e.type === "blob").map((e) => [e.path, e.sha]));
          st.remoteKnown = true;
          st.partial = !!data.truncated;
        } catch (e) {
          if (unreachable(e)) return { uploaded, waiting: st.pending.size };
        }
      }
      for (const path of list) {
        const p = st.pending.get(path); // as it is now: saved again, or settled, since the list was made
        if (!p || p.state || elsewhere(p)) continue;
        if (!this.live(r, st)) break;
        delete p.error;
        let bytes;
        try {
          bytes = await this.inTime(files.read(path), null);
          if (!bytes) throw new Error("the disk doesn't answer");
        } catch (e) {
          const gone = e?.status === 404 || e?.name === "NotFoundError";
          if (gone && await this.inTime(stillThere(r, files), false)) {
            if (st.pending.get(path) === p) st.pending.delete(path); // removed from the copy, and not saved again meanwhile
          } else p.error = "Its file can't be read on this device right now.";
          continue;
        }
        const sha = await blobSha(bytes);
        let there = st.remote.get(path);
        const unlisted = st.partial && !st.remote.has(path);
        if (there === sha || unlisted) {
          // The list can be older than a save made in another tab, or one that got no answer, or be only a part: only
          // GitHub knows.
          try {
            there = (await github.readText(r, path)).sha;
          } catch (e) {
            if (unreachable(e)) { st.offline = true; break; }
            if (unlisted && e.status !== 404) {
              if (st.pending.get(path) === p) p.error = e.message;
              else if (st.pending.has(path)) list.push(path); // saved again just now
              continue;
            }
            there = null;
          }
        }
        if (st.pending.get(path) === p && sha === there) {
          // GitHub has this text already (another tool sent or fetched it): nothing to upload.
          st.pending.delete(path);
          st.bases.set(path, sha);
          this.has(st, path, sha, true);
          st.changed.delete(path);
          continue;
        }
        if (p.sha && p.sha !== sha) {
          // Not the text that was saved: only the person sends another tool's text to GitHub (upload()).
          if (st.pending.get(path) === p) p.error = "Another tool changed this file after you saved it. Open it, then save or upload it.";
          else list.push(path); // saved again just now
          continue;
        }
        p.sha ??= sha; // what the person chose to upload: a later try sends only that
        if (p.base && (unlisted ? there == null : st.remoteKnown && !st.remote.has(path))) {
          if (st.pending.get(path) === p) p.state = "gone";
          else if (st.pending.has(path)) list.push(path); // saved again just now
          continue;
        }
        const text = dec(bytes), exact = await blobSha(text) === sha ? text : bytes; // a file that isn't text goes as it is
        try {
          await this.send(github, r, path, exact, p.base, p.message, [...p.sent ?? [], p.base], () => st.pending.get(path) === p);
        } catch (e) {
          if (unreachable(e)) {
            const now = st.pending.get(path); // GitHub may have it all the same, also when the note was saved again since
            if (now && !now.sent?.includes(sha)) now.sent = [sha, ...now.sent ?? []];
            st.offline = true;
            break;
          }
          if (st.pending.get(path) !== p) { // saved again, or settled, meanwhile: this answer is about the older text
            if (st.pending.has(path)) list.push(path);
            continue;
          }
          if (e.isConflict) p.state = "conflict";
          else if (e.status === 404) p.state = "gone";
          else p.error = e.message;
          continue;
        }
        st.offline = false;
        uploaded++;
        await this.inTime(this.turn(r, path, async () => {
          const now = st.pending.get(path);
          if (!now) return; // a save that went straight to GitHub, or GitHub's version, came after this one
          st.bases.set(path, sha);
          st.remote.set(path, sha);
          if (now !== p && now.sha !== sha) {
            // Saved again during the upload: that text waits on, based on the one GitHub has now.
            now.base = sha;
            this.comesFrom(st, path, sha, sha);
            st.revisions.get(path).set(now.sha, sha);
            if (!now.state) list.push(path);
            return;
          }
          st.pending.delete(path);
          const here = await this.shaHere(files, path).catch(() => sha);
          if (here != null && here !== sha) { st.changed.add(path); return; } // another tool changed it meanwhile
          this.has(st, path, sha, true);
          st.changed.delete(path);
        }));
      }
      if (!this.live(r, st)) return { uploaded, waiting: 0 };
      await this.saveBases(r);
      this.notify(r);
      return { uploaded, waiting: st.pending.size };
    })().finally(() => { st.flushing = null; });
    return st.flushing;
  }

  /**
   * Where a file stands: "waiting" (saved here, waiting to upload), "conflict" (changed on GitHub too), "gone"
   * (deleted or moved on GitHub), "changed" (changed here by another tool), or "".
   */
  status(r, path) {
    const st = this.state(r);
    const p = st.pending.get(path);
    if (p) return p.state || "waiting";
    return st.changed.has(path) ? "changed" : "";
  }

  /** The files changed here (waiting or by another tool), as full paths. */
  changedPaths(r) {
    const st = this.state(r);
    return new Set([...st.changed, ...st.pending.keys()]);
  }

  /** What waits, for the line above the note and Settings: [{ path, state, at }], waiting saves first. */
  async waitingList(r) {
    const files = await this.files(r);
    if (!files) return [];
    const st = this.state(r);
    if (!st.bases) await this.load(r, files).catch(() => {});
    const saves = [...st.pending].sort((a, b) => a[1].at - b[1].at).map(([path, p]) => ({ path, state: p.state || "waiting", at: p.at, error: p.error }));
    const others = [...st.changed].filter((path) => !st.pending.has(path)).sort().map((path) => ({ path, state: "changed" }));
    return [...saves, ...others];
  }

  /** Uploads a file changed here by another tool (or waiting) now: it's checked against its base like any save. */
  async upload(r, path, message) {
    const st = this.state(r);
    if (!st.pending.has(path)) st.pending.set(path, { base: st.bases.get(path) ?? null, at: Date.now(), saved: this.stamp(st), message, state: "", to: goesTo(r) });
    else {
      const p = st.pending.get(path);
      p.state = "";
      p.to = goesTo(r);
      p.saved = this.stamp(st);
      delete p.sha; // the file as it is now, whoever wrote it
    }
    const going = st.flushing, done = await this.flush(r);
    // An upload that was under way had its list already, without this file: it goes now.
    return going && this.status(r, path) === "waiting" ? this.flush(r) : done;
  }

  /** A note deleted or moved on GitHub while its save waited: uploads it again, as a new note at the same path. */
  async recreate(r, path) {
    const st = this.state(r), p = st.pending.get(path);
    if (p) Object.assign(p, { base: null, state: "", sha: undefined, saved: this.stamp(st), to: goesTo(r) }); // the file as it is now
    return this.flush(r);
  }

  /**
   * The person took GitHub's version over their own, made from the version `opened`: the copy gets it, and nothing
   * waits any more. A file another tool changed since stays, marked. Resolves to whether the copy has GitHub's version.
   */
  async settle(r, path, text, sha, opened = this.state(r).pending.get(path)?.sha) {
    const files = await this.files(r);
    const st = this.state(r);
    st.pending.delete(path);
    st.remote.set(path, sha);
    this.comesFrom(st, path, sha, sha);
    let done = true, late = false;
    if (files && this.inVault(r, path)) {
      const bytes = await this.exactBytes(st.github, r, text, sha).catch(() => null);
      done = await this.inTime(this.turn(r, path, async () => {
        try {
          if (!bytes) throw new Error("GitHub's file didn't come");
          const now = await this.shaHere(files, path);
          if (late || !this.live(r, st)) return false;
          if (now != null && ![opened, this.lateSave(st, path, opened), st.bases.get(path), sha].includes(now)) throw new Error("changed by another tool");
          if (now !== sha) await files.write(path, bytes);
        } catch {
          st.changed.add(path);
          return false;
        }
        st.bases.set(path, sha);
        this.has(st, path, sha);
        st.changed.delete(path);
        return true;
      }), null);
      if (done === null) {
        late = true; // the file stays as it is, also when the disk answers after all
        done = false;
        st.changed.add(path);
      }
    } else st.changed.delete(path);
    await this.saveBases(r);
    this.notify(r);
    return done;
  }

  /** Whether "search inside notes" searches the copy (it's been brought up to date once, or GitHub can't be reached). */
  searchesHere(r) {
    const st = this.state(r);
    return !!st.files && (st.offline || !!st.syncedAt);
  }

  async searchCode(github, r, query) {
    const files = await this.files(r);
    if (!files || !this.searchesHere(r)) return github.searchCode(r, query);
    const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
    const items = [];
    for (const f of await files.list(false, prefixOf(r))) {
      if (!SEARCHED.test(f.path) || f.size > 2_000_000) continue;
      let text;
      try { text = dec(await f.bytes()).toLowerCase(); } catch { continue; } // one file that can't be read
      if (words.every((w) => text.includes(w))) items.push({ path: f.path });
      if (items.length >= 100) break;
    }
    return { items };
  }

  // ---- Settings ----

  /** Forgets what the app knew about a copy, so the next open looks again. */
  reset(r) {
    this.repos.delete(r.id);
  }

  /** Drops what the device keeps about a copy's versions. */
  async forget(r) {
    for (const key of ["bases", "arriving"]) await idb("meta", "readwrite", (s) => s.delete(`${key}:${mirrorId(r)}`)).catch(() => {});
  }

  /** The browser's copy, also when this session last saw the copy in a folder. */
  browserFiles(r) {
    return new BrowserFiles(mirrorId(r));
  }

  /**
   * What GitHub doesn't have yet and leaving the copy would lose: { saves: [{ path, sha }], folder }. The browser's
   * files are deleted, so each is compared with the versions known to be GitHub's: the list of what waits can miss one
   * (the app closed before it was written). A folder keeps its files: there it's the saves that wait.
   */
  async unsent(r) {
    const st = this.state(r), folder = await folderOf(mirrorId(r));
    await this.inTime(Promise.allSettled([...st.turns.values()]), null); // a save being written now counts
    const began = st.steps;
    const arriving = await this.readArriving(r), kept = await this.readRecord(r); // in the order a download notes them
    // The undo of a save that got no answer has a text GitHub had before, but not now if that save arrived.
    const undone = new Set([...Object.entries(kept?.pending || {}), ...st.pending].filter(([, p]) => p.sent?.some((x) => x !== p.sha)).map(([path]) => path));
    const isGitHubs = ({ path, sha }) => !!sha && !undone.has(path) && (st.bases?.get(path) === sha || st.remote.get(path) === sha || kept?.bases?.[path] === sha
      || !!arriving?.[path]?.includes(sha) || st.arrived.some(([p, s]) => p === path && s === sha));
    const pending = [...Object.entries(kept?.pending || {}), ...st.pending].map(([path, p]) => ({ path, sha: p.sha ?? "" }));
    const found = folder ? pending : [];
    if (!folder) {
      const shas = new Map([...Object.entries(await this.readShas(r) || {}), ...st.shaCache]), waits = new Set(pending.map((p) => p.path));
      // The vault's Folder setting may have changed: of the files outside it only the saves that wait count.
      const list = (await this.browserFiles(r).list()).filter((f) => this.inVault(r, f.path) || waits.has(f.path));
      await eachAtMost(list, HASH_AT_ONCE, async (f) => {
        try {
          found.push({ path: f.path, sha: shas.get(`${f.path}|${f.mtime}|${f.size}`) ?? await blobSha(await f.bytes()) });
        } catch (e) {
          if (e?.status !== 404) throw e; // removed by another tab meanwhile
        }
      });
    }
    // Written during this look, maybe after its file was looked at: a save, or a download, which is GitHub's.
    for (const [path, { n, sha }] of st.seen) if (n > began && sha) found.push({ path, sha });
    // A write the disk hasn't answered yet isn't in the file so far.
    for (const [path, { sha }] of st.late) if (st.turns.has(path)) found.push({ path, sha });
    const saves = found.filter((s, i) => !isGitHubs(s) && found.findIndex((x) => x.path === s.path && x.sha === s.sha) === i);
    return { saves: saves.sort((a, b) => (a.path < b.path ? -1 : 1)), folder: folder?.name || "" };
  }

  /** Throws an UnsentError when leaving the copy would lose a save that isn't in `agreed`, as it is now. */
  async mayLeave(r, agreed) {
    const { saves, folder } = await this.unsent(r);
    if (saves.some((s) => !agreed.some((a) => a.path === s.path && a.sha === s.sha))) throw new UnsentError(saves, folder);
  }

  /**
   * Keeps the copy in a folder from now on (the browser's copy is dropped); the folder's files are used as they are.
   * This, `useBrowser` and `drop` refuse while saves wait, except those the person agreed to lose (`agreed`, from the
   * UnsentError). The folder it's in already, picked again to be allowed, keeps all that's known about the copy.
   */
  async useFolder(r, handle, agreed = []) {
    const now = await folderOf(mirrorId(r));
    if (now && await this.inTime(Promise.resolve(now.isSameEntry?.(handle)).catch(() => false), false)) {
      await this.inTime(Promise.allSettled([...this.state(r).turns.values()]), null);
      await keepFolder(mirrorId(r), handle);
      this.reset(r);
      return;
    }
    await this.mayLeave(r, agreed);
    this.reset(r); // a save or a download into the old place that hasn't been written yet is refused from here on
    await keepFolder(mirrorId(r), handle);
    this.reset(r);
    await new BrowserFiles(mirrorId(r)).clear().catch(() => {});
    await this.forget(r);
    this.reset(r);
  }

  /** Back to a copy in the browser: the folder and its files stay on the disk, the app forgets it. */
  async useBrowser(r, agreed = []) {
    await this.mayLeave(r, agreed);
    this.reset(r);
    await forgetFolder(mirrorId(r));
    this.reset(r);
    await this.forget(r);
    this.reset(r);
  }

  /** Drops the browser's copy (it's downloaded again on the next open). */
  async drop(r, agreed = []) {
    await this.mayLeave(r, agreed);
    this.reset(r);
    await new BrowserFiles(mirrorId(r)).clear().catch(() => {});
    await this.forget(r);
    this.reset(r);
  }

  /** Nothing is kept of this vault from here on, also by a load or a download that is still running. */
  stop(id, otherTab = false) {
    this.deleted.set(id, otherTab);
    this.repos.delete(id);
  }

  /** The vault is opened again, so it's kept again. What another tab deleted waits for `again`: the vault or a token added anew. */
  wanted(id, again = false) {
    if (this.deleted.has(id) && (again || !this.deleted.get(id))) {
      this.deleted.delete(id);
      this.repos.delete(id);
    }
  }

  /**
   * Deletes the browser's copy for good, with every record of it: a load still running doesn't bring it back.
   * `tell` lets the other tabs know, right before; the short wait is for them, as well as it can be (a frozen tab can
   * still write later, and Settings then lists what it wrote). Throws when the browser refuses, and then the copy is as it was.
   */
  async remove(r, agreed = [], tell = () => {}) {
    await this.mayLeave(r, agreed);
    const { turns } = this.state(r);
    this.stop(r.id);
    tell();
    await Promise.all([this.inTime(Promise.allSettled([...turns.values()]), null), new Promise((done) => { setTimeout(done, 150); })]);
    try {
      await this.browserFiles(r).wipe(["bases", "arriving", "shas"].map((key) => `${key}:${mirrorId(r)}`));
    } catch (e) {
      this.wanted(r.id, true);
      throw e;
    }
  }

  /** The repo ids that have a copy in this browser and aren't in `repos`: vaults removed from the list. */
  async leftovers(repos) {
    const listed = new Set(repos.map(mirrorId));
    return (await idsWithFiles(mirrorId({ id: "" }))).filter((id) => !listed.has(id)).map((id) => id.slice(mirrorId({ id: "" }).length));
  }

  /** Asks again for the folder (from a tap). Resolves to whether it's allowed. */
  async allow(r) {
    const handle = await folderOf(mirrorId(r));
    try {
      const ok = handle && (await handle.requestPermission({ mode: "readwrite" })) === "granted";
      if (ok) this.reset(r);
      return !!ok;
    } catch {
      return false;
    }
  }

  /** How much the browser's copy takes: { files, bytes }; null when the copy is a folder or there's none. */
  async size(r) {
    if (await folderOf(mirrorId(r))) return null;
    try {
      const list = await new BrowserFiles(mirrorId(r)).list();
      return { files: list.length, bytes: list.reduce((n, f) => n + f.size, 0) };
    } catch {
      return null;
    }
  }

  /** Where the copy is kept, for Settings: { folder: the folder's name or "", clone: whether it's a git clone }. */
  async place(r) {
    const handle = await folderOf(mirrorId(r));
    return { folder: handle?.name || "", clone: handle ? await this.isClone(r) : false };
  }

  /** Whether the copy's folder is a git clone (it has a .git folder). */
  async isClone(r) {
    const handle = await folderOf(mirrorId(r));
    if (!handle) return false;
    try {
      await handle.getDirectoryHandle(".git");
      return true;
    } catch {
      return false;
    }
  }
}
