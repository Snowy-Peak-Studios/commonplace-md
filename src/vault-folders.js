// Folders for the list of vaults at the top of the files, on this device only: the folders' names in their order, and
// which vault (by its id) is in which. The vaults themselves aren't touched, so moving one can't change what it opens.
// { folders: ["Work"], of: { "my-notes": "Work" } }

export const FOLDER_NAME_LENGTH = 40;

const same = (a, b) => a.toLowerCase() === b.toLowerCase();
export const cleanFolderName = (s) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "");

/** What is stored, made safe: names once each, and only vaults whose folder is there. */
export function readVaultFolders(value) {
  const saved = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const folders = [];
  for (const name of Array.isArray(saved.folders) ? saved.folders.map(cleanFolderName) : []) {
    if (name && name.length <= FOLDER_NAME_LENGTH && !folders.some((f) => same(f, name))) folders.push(name);
  }
  const of = saved.of && typeof saved.of === "object" && !Array.isArray(saved.of) ? Object.entries(saved.of) : [];
  return { folders, of: Object.fromEntries(of.filter(([, name]) => folders.includes(name))) };
}

/** Why a folder can't have this name, or "". `old` is the name it has now. */
export function folderNameProblem(state, name, old = "") {
  const clean = cleanFolderName(name);
  if (!clean) return "Type a name for the folder.";
  if (clean.length > FOLDER_NAME_LENGTH) return `Use at most ${FOLDER_NAME_LENGTH} characters.`;
  if (state.folders.some((f) => f !== old && same(f, clean))) return "There is a folder with that name already.";
  return "";
}

export const addFolder = (state, name) => ({ ...state, folders: [...state.folders, cleanFolderName(name)] });
export const renameFolder = (state, old, name) => ({
  folders: state.folders.map((f) => (f === old ? cleanFolderName(name) : f)),
  of: Object.fromEntries(Object.entries(state.of).map(([id, f]) => [id, f === old ? cleanFolderName(name) : f])),
});
/** Takes a folder away; its vaults have none then. */
export const removeFolder = (state, name) => readVaultFolders({ ...state, folders: state.folders.filter((f) => f !== name) });
/** Puts a vault in a folder, or in none (""). */
export const moveVault = (state, id, name) => readVaultFolders({ ...state, of: { ...state.of, [id]: name } });
/** Forgets where removed vaults were, so a new vault that gets the same id starts without a folder. */
export const forgetVaults = (state, ids) => ({ ...state, of: Object.fromEntries(Object.entries(state.of).filter(([id]) => !ids.includes(id))) });

/** The vaults as the list shows them, each in its own order: those without a folder, then each folder with its vaults. */
export function groupVaults(repos, state) {
  const folderOf = (r) => (Object.hasOwn(state.of, r.id) ? state.of[r.id] : "");
  return { loose: repos.filter((r) => !folderOf(r)), folders: state.folders.map((name) => ({ name, repos: repos.filter((r) => folderOf(r) === name) })) };
}
