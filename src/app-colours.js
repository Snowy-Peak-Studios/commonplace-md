// The colours of the whole app: this person's choice on this device (Settings › Look › Colour scheme). "The app's own"
// is the default and follows the device's light or dark; any other scheme is one block in src/styles/schemes.css, which
// <html data-app-colours="<id>"> switches on. src/early-colours.js puts the saved one on before the page is drawn.
import { store } from "./store.js";

/**
 * The schemes offered, in order. `dark` says how the page looks (for diagrams), `bar` is the colour of a phone's top
 * bar: the scheme's --bg-side when dark, its --bg when light, as with the app's own.
 */
export const APP_COLOURS = [
  { id: "app", label: "The app's own" },
  { id: "one-dark", label: "One Dark", dark: true, bar: "#21252b" },
  { id: "dracula", label: "Dracula", dark: true, bar: "#21222c" },
  { id: "nord", label: "Nord", dark: true, bar: "#292e39" },
  { id: "solarized-dark", label: "Solarized Dark", dark: true, bar: "#00242d" },
  { id: "github-light", label: "GitHub Light", dark: false, bar: "#ffffff" },
  { id: "solarized-light", label: "Solarized Light", dark: false, bar: "#fdf6e3" },
  { id: "paper", label: "Paper", dark: false, bar: "#faf7f0" },
];

/** The scheme for a saved choice: the app's own for anything unknown or missing. */
export const appScheme = (value) => APP_COLOURS.find((s) => s.id === value) || APP_COLOURS[0];

/** The store key for one person's scheme, by GitHub login (in any case), or for the device with no login, as for Art. */
export function appColoursKey(login) {
  const who = typeof login === "string" ? login.trim().toLowerCase() : "";
  return who ? `appColours:${who}` : "appColours";
}
/** One person's scheme on this device (`s` is the store; tests pass their own). */
export const appColoursFor = (login, s = store) => appScheme(s.get(appColoursKey(login))).id;
/** Keeps one person's scheme on this device; false when storage is blocked or full. */
export const keepAppColours = (login, id, s = store) => s.set(appColoursKey(login), appScheme(id).id);

/** Puts a scheme on the page: on <html>, and on the colour of a phone's top bar. Returns whether anything changed. */
export function applyAppColours(id, doc = document) {
  const scheme = appScheme(id), root = doc.documentElement;
  const before = root.dataset.appColours;
  if (scheme.bar) root.dataset.appColours = scheme.id;
  else delete root.dataset.appColours;
  for (const meta of doc.querySelectorAll('meta[name="theme-color"]')) {
    meta.dataset.own ||= meta.getAttribute("content");
    meta.setAttribute("content", scheme.bar || meta.dataset.own);
  }
  return root.dataset.appColours !== before;
}

/** Whether the page is dark now: as the scheme on it says, else as the device asks. */
export function pageIsDark(doc = document, match = (q) => matchMedia(q)) {
  return appScheme(doc.documentElement.dataset.appColours).dark ?? match("(prefers-color-scheme: dark)").matches;
}
