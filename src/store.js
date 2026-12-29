// This browser's storage. Every access is guarded: storage can be blocked or full.

const PREFIX = "commonplace:";
const OLD_PREFIX = "notes-app:";

/**
 * Moves every key from one prefix to another in a Storage-like object (localStorage), once:
 * a key already under the new prefix wins, and the old key is removed either way. Returns how many moved.
 */
export function migratePrefix(storage, from, to) {
  let moved = 0;
  const keys = [];
  try {
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i);
      if (k != null && k.startsWith(from)) keys.push(k);
    }
  } catch {
    return 0;
  }
  for (const k of keys) {
    try {
      const next = to + k.slice(from.length);
      if (storage.getItem(next) == null) {
        storage.setItem(next, storage.getItem(k));
        moved++;
      }
      storage.removeItem(k);
    } catch { /* storage full or blocked: try the next key */ }
  }
  return moved;
}

// Older versions of the app kept everything under "notes-app:". Same origin, so it moves over here.
try {
  if (typeof localStorage !== "undefined") migratePrefix(localStorage, OLD_PREFIX, PREFIX);
} catch { /* storage blocked */ }

export const store = {
  prefix: PREFIX,
  get(key, fallback = null) {
    try {
      const v = localStorage.getItem(PREFIX + key);
      return v == null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
  remove(key) {
    try { localStorage.removeItem(PREFIX + key); } catch { /* nothing to do */ }
  },
};

const fieldsKey = (r) => `${r.owner}/${r.repo}`.toLowerCase();
const allFields = (s) => {
  const all = s.get("taskFields");
  return all && typeof all === "object" && !Array.isArray(all) ? all : {};
};

/**
 * Each repo's task fields as last read from GitHub (the `tasks` of its marker file; null: it has none), kept on this
 * device for when GitHub can't be reached: "owner/repo" -> tasks. Undefined when they were never read here.
 */
export const keptTaskFields = (repo, s = store) => {
  const all = allFields(s);
  return Object.hasOwn(all, fieldsKey(repo)) ? all[fieldsKey(repo)] : undefined;
};

export function keepTaskFields(repo, tasks, s = store) {
  if (JSON.stringify(keptTaskFields(repo, s)) !== JSON.stringify(tasks)) s.set("taskFields", { ...allFields(s), [fieldsKey(repo)]: tasks });
}

/** Leaves only the fields of these repos: a removed vault's go from the device too. */
export function pruneTaskFields(repos, s = store) {
  const all = allFields(s), wanted = new Set(repos.filter((r) => !r.local).map(fieldsKey));
  const left = Object.entries(all).filter(([k]) => wanted.has(k));
  if (left.length < Object.keys(all).length) s.set("taskFields", Object.fromEntries(left));
}

/**
 * A note's stored drafts, newest first. One is kept as { id, text, sha, at }; the ones before it that wait for
 * Restore or Discard are in its `older` list, so a version of the app that knows only one still reads the newest.
 * One stored before drafts had an id gets it from its time, the same in every tab.
 */
export function readDrafts(value) {
  const list = value && typeof value === "object" ? [value, ...(Array.isArray(value.older) ? value.older : [])] : [];
  return list.filter((d) => typeof d?.text === "string").map(({ older, ...d }) => ({ ...d, id: d.id ?? `at-${d.at}` }));
}
/** What to store for a note's drafts, or null when there are none. */
export function packDrafts([first, ...older]) {
  return first ? { ...first, ...(older.length ? { older } : {}) } : null;
}

/**
 * Settings › Look › Art: which of the app's own pictures show. Each choice lists its values, the default first:
 * the night strip under the file list, the cabin while a note loads (or only the words), and the small scenes on
 * empty screens and above Settings.
 */
export const ART_CHOICES = Object.freeze({ strip: Object.freeze(["show", "own", "hide"]), loading: Object.freeze(["cabin", "own", "plain"]), scenes: Object.freeze(["show", "hide"]) });

/**
 * The store key for one person's art: "art:<login>" for the GitHub login this device is signed in with (logins
 * don't care about case), or "art" with no login, so two people sharing a browser each keep their own.
 */
export function artKey(login) {
  const who = typeof login === "string" ? login.trim().toLowerCase() : "";
  return who ? `art:${who}` : "art";
}

/** A saved art choice made safe: anything missing or unknown reads as the default. */
export function readArt(value) {
  const saved = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return Object.fromEntries(Object.entries(ART_CHOICES).map(([k, values]) => [k, values.includes(saved[k]) ? saved[k] : values[0]]));
}

/** One person's art on this device (`s` is the store; tests pass their own). */
export const artFor = (login, s = store) => readArt(s.get(artKey(login)));
/** Keeps one person's art on this device; false when storage is blocked or full. */
export const keepArt = (login, art, s = store) => s.set(artKey(login), readArt(art));

/**
 * Brings a saved repo up to date. Older settings had one `vault` switch that also put new notes in
 * Notes/, started from Templates/Note.md; now those are the repo's own `notes` and `template` fields.
 */
export function upgradeRepo(r) {
  if (r && r.vault && r.notes == null) return { ...r, notes: "Notes", template: r.template ?? "Templates/Note.md" };
  return r;
}

/** Whether two entries of the list of vaults say the same; an empty field is the same as none. */
export function sameRepo(a, b) {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => JSON.stringify(a[k] || "") === JSON.stringify(b[k] || ""));
}

const PLACE = ["local", "owner", "repo", "branch", "folder"];
/** One of those fields as Settings would write it: an older entry can lack the branch, or have a folder with a slash. */
const tidy = (r, k) => (k === "branch" ? r.branch || "main" : k === "folder" ? (r.folder || "").replace(/\/+$/, "") : r[k] || "");
/** Whether two entries point at the same files. */
export const samePlace = (a, b) => PLACE.every((k) => tidy(a, k) === tidy(b, k));

/** A vault changed in two tabs: each field as `mine` changed it, else as `theirs` has it. Where it is goes as one. */
function joinRepo(base, mine, theirs) {
  const out = { ...theirs };
  const changed = (k) => JSON.stringify(mine[k] || "") !== JSON.stringify(base[k] || "");
  for (const k of new Set([...Object.keys(base), ...Object.keys(mine)])) if (!PLACE.includes(k) && changed(k)) out[k] = mine[k];
  if (!samePlace(mine, base)) for (const k of PLACE) if (k in mine) out[k] = mine[k]; else delete out[k];
  return [mine, theirs].find((r) => sameRepo(r, out)) ?? out;
}

const placeOf = (r) => (r.local ? `local:${r.id}` : [r.owner, r.repo].join("/").toLowerCase() + `:${r.branch || ""}:${r.folder || ""}`);

/**
 * One list of vaults from two tabs: `base` is the list this tab started from, `mine` the one it wants to keep, `theirs`
 * the one stored now. What each added or changed stays, and what either removed goes. When both changed the same field of
 * a vault, `mine` is the newer. An unchanged entry is the given object, so it's still the same vault to the app.
 */
export function joinRepos(base, mine, theirs) {
  const find = (list, id) => list.find((r) => r.id === id);
  const out = [];
  for (const r of theirs) {
    if (typeof r?.id !== "string") continue; // not a vault
    const was = find(base, r.id), now = find(mine, r.id);
    if (!was) out.push(r); // added in another tab
    else if (now) out.push(joinRepo(was, now, r));
  }
  for (const r of mine) {
    if (find(base, r.id)) continue; // kept above, or removed in another tab
    const same = out.findIndex((x) => !find(base, x.id) && placeOf(x) === placeOf(r));
    if (same >= 0) { // added in both
      out[same] = out[same].id === r.id ? r : { ...r, id: out[same].id };
      continue;
    }
    let id = r.id;
    while (find(out, id)) id += "-2";
    out.push(id === r.id ? r : { ...r, id });
  }
  return out;
}

/** Missing, legacy or malformed overview preferences never enable cross-vault reading. */
export function upgradeInboxOverview(value) {
  const off = { version: 1, enabled: false, repo: "", path: "" };
  if (!value || typeof value !== "object" || Array.isArray(value) || value.version !== 1) return off;
  const repo = typeof value.repo === "string" ? value.repo : "";
  const path = typeof value.path === "string" ? value.path : "";
  const valid = !!repo && !!path && !/[\\:\x00-\x1f]/.test(path) && !path.startsWith("/")
    && !path.split("/").some((s) => !s || s === "." || s === "..") && /\.md$/i.test(path);
  return { version: 1, enabled: value.enabled === true && valid, repo: valid ? repo : "", path: valid ? path : "" };
}

export function migrateInboxOverview(storage) {
  const key = PREFIX + "inboxOverview";
  try {
    const raw = storage.getItem(key);
    if (raw == null) return false;
    let parsed;
    try { parsed = JSON.parse(raw); } catch { /* malformed preferences become off */ }
    const next = JSON.stringify(upgradeInboxOverview(parsed));
    if (raw === next) return false;
    storage.setItem(key, next);
    return true;
  } catch { return false; /* blocked storage leaves the overview off */ }
}

try { if (typeof localStorage !== "undefined") migrateInboxOverview(localStorage); } catch { /* no browser storage */ }
