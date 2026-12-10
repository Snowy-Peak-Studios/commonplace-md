// The fonts notes are read and edited in: this device's choice, one for the reading view and one for the editor.
// Kept in the browser's storage (store key "fonts"); it never changes a note. A font of the person's own is named
// as it is installed on the device, and the app's usual fonts stay behind it, so a missing one falls back safely.

/** The app's usual text font (tokens.css --font): the default for both views. */
export const DEFAULT_STACK = '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", sans-serif';

/** The fonts offered in Settings. Each stack ends in a generic family, so something always shows. */
export const FONT_CHOICES = [
  { id: "default", label: "App default", stack: DEFAULT_STACK },
  { id: "system", label: "System", stack: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", sans-serif' },
  { id: "serif", label: "Serif", stack: 'Charter, "Iowan Old Style", "Palatino Linotype", Georgia, Cambria, "Times New Roman", serif' },
  { id: "legible", label: "Easy to read", stack: '"Atkinson Hyperlegible", Verdana, Tahoma, "Segoe UI", sans-serif' },
  { id: "mono", label: "Monospace", stack: 'ui-monospace, "Cascadia Code", "SF Mono", Menlo, Consolas, monospace' },
  { id: "custom", label: "A font on this device…" },
];

/** The two views a font is chosen for. */
export const FONT_VIEWS = ["read", "edit"];

const GENERIC = new Set(["serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "ui-serif", "ui-sans-serif", "ui-monospace", "ui-rounded", "math", "emoji"]);
const MAX_NAME = 80;

/**
 * A font name the person typed, made safe to put in a CSS font-family: quotes, backslashes, semicolons, braces,
 * angle brackets and control characters go, spaces are collapsed, and it's cut to 80 characters. "" when nothing is left.
 */
export function cleanFontName(name) {
  if (typeof name !== "string") return "";
  return name.replace(/[\x00-\x1f\x7f"'\\;{}<>()@!*/]/g, " ").replace(/,/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_NAME).trim();
}

/** One view's saved choice, brought to a known shape: an unknown choice is the default, a custom one keeps its name. */
export function upgradeViewFont(value) {
  const choice = value && typeof value === "object" && FONT_CHOICES.some((c) => c.id === value.choice) ? value.choice : "default";
  const custom = cleanFontName(value?.custom);
  return { choice: choice === "custom" && !custom ? "default" : choice, custom };
}

/** This device's fonts, from whatever was stored (missing or malformed means the defaults). */
export function upgradeFonts(value) {
  const v = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  return { version: 1, read: upgradeViewFont(v.read), edit: upgradeViewFont(v.edit) };
}

/** A font name as CSS: a generic family stays bare, any other name is quoted. */
const quoted = (name) => GENERIC.has(name.toLowerCase()) ? name.toLowerCase() : `"${name}"`;

/** The CSS font-family for one view's choice; a custom font is put before the app's default, which is its fallback. */
export function fontStack(view) {
  const v = upgradeViewFont(view);
  if (v.choice === "custom") return `${quoted(v.custom)}, ${DEFAULT_STACK}`;
  return FONT_CHOICES.find((c) => c.id === v.choice)?.stack || DEFAULT_STACK;
}

/** The words shown for a choice, e.g. in a hint: the custom font's own name. */
export function fontLabel(view) {
  const v = upgradeViewFont(view);
  return v.choice === "custom" ? v.custom : FONT_CHOICES.find((c) => c.id === v.choice)?.label || "App default";
}

/**
 * Whether a font of this name is installed, measured on a 2D canvas context: a sample drawn in the font, with each
 * generic family behind it, is a different width from the generic family alone. A generic name is always there.
 * Fonts can't be listed without asking, so this is the way to tell; a font that draws just like the fallbacks
 * counts as missing, which only means the hint says so.
 */
export function fontInstalled(name, ctx) {
  const clean = cleanFontName(name);
  if (!clean) return false;
  if (GENERIC.has(clean.toLowerCase())) return true;
  if (!ctx || typeof ctx.measureText !== "function") return true;
  const sample = "mmmmmmmmmmlliWWQ@#0123456789";
  return ["monospace", "serif", "sans-serif"].some((base) => {
    ctx.font = `72px ${base}`;
    const plain = ctx.measureText(sample).width;
    ctx.font = `72px ${quoted(clean)}, ${base}`;
    return ctx.measureText(sample).width !== plain;
  });
}

/**
 * How long a note's lines of text may be in Read mode, in characters (store key "lineLength"): 0 is no limit.
 * About 60 to 75 is comfortable to read; the default is 68. Tables, blocks, pictures and code are never limited.
 */
export const LINE_LENGTH = { min: 45, max: 120, step: 1, usual: 68 };

/** The saved line length, or the usual one when it's missing or not a whole number in range. */
export function readLineLength(value) {
  const n = typeof value === "string" && value.trim() ? Number(value) : value;
  if (n === 0) return 0;
  return Number.isInteger(n) && n >= LINE_LENGTH.min && n <= LINE_LENGTH.max ? n : LINE_LENGTH.usual;
}

/**
 * How wide a note is when Settings › Look › Note width is Custom, in pixels (store key "noteWidthCustom"): the
 * note's whole column, its side margins included. The narrowest is a narrow column; the widest is more than most
 * screens have, so the column then simply fills the room beside the file list. The middle column is 760.
 */
export const NOTE_WIDTH = { min: 480, max: 2400, step: 10, usual: 960 };

/** The saved custom note width, kept within the limits and rounded to whole pixels; the usual one when it isn't a number. */
export function readNoteWidth(value) {
  const n = typeof value === "string" && value.trim() ? Number(value) : value;
  if (typeof n !== "number" || !Number.isFinite(n)) return NOTE_WIDTH.usual;
  return Math.round(Math.min(NOTE_WIDTH.max, Math.max(NOTE_WIDTH.min, n)));
}
