// The colours code is shown in: this device's choice (Settings › Look › Code colours), kept in the browser's storage
// (store key "codeColours"). "The app's own" is the default and follows the page's colours (--syn-* in tokens.css,
// or in the app's colour scheme, schemes.css). Every other scheme brings its own code background and text colour, so a dark scheme shows a dark code box
// on a light page too. Each colour is at least 4.5:1 on its scheme's background (tests/code-colours.test.js); where
// a scheme's own colour was fainter, it was made a little lighter or darker and keeps its hue.
// The colours go on <html> as CSS custom properties: --code-box-bg and --code-box-text (a code block in the reading
// view, preview.css; a code file in the editor, editor.css) and --code-<token> for the editor's code colours.

/** The kinds of code the colours are for, as the editor's colours name them (tokens.css --syn-<kind>). */
export const CODE_TOKENS = ["keyword", "string", "number", "comment", "property", "type", "function"];

/**
 * The other colours the editor can give code (src/editor.js): with the app's own they are the page's --muted (meta),
 * --danger (invalid, deleted) and --accent (links, urls, a search match); a scheme brings its own, so they read on its box.
 */
export const CODE_EXTRA = ["meta", "invalid", "link"];

/** Every colour a scheme has, besides its text. */
export const CODE_KINDS = [...CODE_TOKENS, ...CODE_EXTRA];

/** The default: the app's own colours, from tokens.css, light or dark with the page. */
export const DEFAULT_CODE_COLOURS = "app";

/**
 * The schemes offered in Settings, in order. `dark` says whether its code box is dark. A colour noted "was ..."
 * is the scheme's own one, changed only to read on its background.
 */
export const CODE_COLOURS = [
  { id: "app", label: "The app's own" },
  {
    id: "monokai", label: "Monokai", dark: true, bg: "#272822", text: "#f8f8f2",
    colours: {
      keyword: "#fa4f8d", // was #f92672
      string: "#e6db74", number: "#ae81ff",
      comment: "#939081", // was #75715e
      property: "#fd971f", type: "#66d9ef", function: "#a6e22e",
      meta: "#939081", invalid: "#fa4f8d", link: "#66d9ef",
    },
  },
  {
    id: "dracula", label: "Dracula", dark: true, bg: "#282a36", text: "#f8f8f2",
    colours: {
      keyword: "#ff79c6", string: "#f1fa8c", number: "#bd93f9",
      comment: "#8692b9", // was #6272a4
      property: "#ffb86c", type: "#8be9fd", function: "#50fa7b",
      meta: "#8692b9", invalid: "#ff5555", link: "#8be9fd",
    },
  },
  {
    id: "one-dark", label: "One Dark", dark: true, bg: "#282c34", text: "#abb2bf",
    colours: {
      keyword: "#c678dd", string: "#98c379", number: "#d19a66",
      comment: "#90959e", // was #5c6370
      property: "#e2737c", // was #e06c75
      type: "#e5c07b", function: "#61afef",
      meta: "#90959e", invalid: "#e2737c", link: "#61afef",
    },
  },
  {
    id: "github-dark", label: "GitHub Dark", dark: true, bg: "#0d1117", text: "#e6edf3",
    colours: { keyword: "#ff7b72", string: "#a5d6ff", number: "#79c0ff", comment: "#8b949e", property: "#79c0ff", type: "#ffa657", function: "#d2a8ff",
      meta: "#8b949e", invalid: "#ffa198", link: "#58a6ff" },
  },
  {
    id: "solarized-dark", label: "Solarized Dark", dark: true, bg: "#002b36",
    text: "#93a1a1", // base1, a step brighter than base0, so comments still stand apart
    colours: {
      keyword: "#859900", string: "#2aa198",
      number: "#de66a0", // was #d33682
      comment: "#829298", // was #586e75
      property: "#3a95d6", // was #268bd2
      type: "#b58900",
      function: "#3a95d6", // was #268bd2
      meta: "#829298", // was #586e75
      invalid: "#ec6a67", // was #dc322f
      link: "#2aa198",
    },
  },
  {
    id: "solarized-light", label: "Solarized Light", dark: false, bg: "#fdf6e3",
    text: "#586e75", // base01, a step darker than base00
    colours: {
      keyword: "#687700", // was #859900
      string: "#207c75", // was #2aa198
      number: "#c8337c", // was #d33682
      comment: "#677171", // was #93a1a1
      property: "#2073ae", // was #268bd2
      type: "#8b6900", // was #b58900
      function: "#2073ae", // was #268bd2
      meta: "#677171", // was #93a1a1
      invalid: "#c92f2c", // was #dc322f
      link: "#2073ae", // was #268bd2
    },
  },
  {
    id: "github-light", label: "GitHub Light", dark: false, bg: "#ffffff", text: "#24292f",
    colours: { keyword: "#cf222e", string: "#0a3069", number: "#0550ae", comment: "#6e7781", property: "#0550ae", type: "#953800", function: "#8250df",
      meta: "#6e7781", invalid: "#cf222e", link: "#0969da" },
  },
];

/** Every custom property a scheme sets on <html>; the app's own sets none of them. */
export const CODE_COLOUR_PROPS = ["--code-box-bg", "--code-box-text", ...CODE_KINDS.map((k) => `--code-${k}`)];

/** A saved choice brought to a known scheme's id: anything unknown or missing is the app's own. */
export function codeColoursId(value) {
  return CODE_COLOURS.some((s) => s.id === value) ? value : DEFAULT_CODE_COLOURS;
}

/** The scheme for a saved choice (the app's own for anything unknown). */
export const codeScheme = (value) => CODE_COLOURS.find((s) => s.id === codeColoursId(value));

/** The custom properties a scheme puts on <html>, as { "--code-box-bg": "#272822", ... }; {} for the app's own. */
export function codeColourProps(value) {
  const s = codeScheme(value);
  if (!s.colours) return {};
  const props = { "--code-box-bg": s.bg, "--code-box-text": s.text };
  for (const k of CODE_KINDS) props[`--code-${k}`] = s.colours[k];
  return props;
}

/**
 * Puts a scheme on an element (the page's <html>): its custom properties on the element's style, and the class
 * `code-scheme` while one other than the app's own is on (editor.css colours a code file's editor only then).
 * Returns the id put on.
 */
export function applyCodeColours(el, value) {
  const id = codeColoursId(value);
  const props = codeColourProps(id);
  for (const name of CODE_COLOUR_PROPS) {
    if (props[name]) el.style.setProperty(name, props[name]);
    else el.style.removeProperty(name);
  }
  el.classList.toggle("code-scheme", id !== DEFAULT_CODE_COLOURS);
  el.dataset.codeColours = id;
  return id;
}
