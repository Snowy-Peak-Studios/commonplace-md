// Settings in tabs: which tabs there are, which one opens, and moving between them with the keyboard.
// The page itself is drawn in src/app.js (showSettings); this holds the rules, so they can be tested.

/** The tabs, in order. Each holds one or more of the page's cards. */
export const SETTINGS_TABS = [
  { id: "vaults", label: "Vaults", icon: "folder" },
  { id: "look", label: "Look", icon: "read" },
  { id: "github", label: "GitHub", icon: "key" },
  { id: "device", label: "This device", icon: "history" },
  { id: "about", label: "About", icon: "info" },
];
const IDS = new Set(SETTINGS_TABS.map((t) => t.id));

/**
 * The tab Settings opens on. A tab named in the address (`#/settings?tab=look`) wins; adding a repo and Task fields
 * open Vaults; a token for another owner opens GitHub; otherwise the tab last shown, else the first.
 */
export function settingsTab({ asked = "", adding = false, fields = false, tokenOwner = "", last = "" } = {}) {
  if (IDS.has(asked)) return asked;
  if (adding || fields) return "vaults";
  if (tokenOwner) return "github";
  if (IDS.has(last)) return last;
  return SETTINGS_TABS[0].id;
}

/**
 * The tab a key moves to from `id` in the tab row: Left and Right go to the one beside it (round the ends), Home and End
 * to the first and last. Null for any other key.
 */
export function tabForKey(id, key) {
  const i = SETTINGS_TABS.findIndex((t) => t.id === id);
  const n = SETTINGS_TABS.length;
  const at = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: n - 1 }[key];
  return at == null || i < 0 ? null : SETTINGS_TABS[(at + n) % n].id;
}
