// Save a copy of the note's source without changing the note, its draft or its vault.
import { toLf } from "./vault.js";
const FORMATS = { md: { label: "Markdown", mime: "text/markdown" }, txt: { label: "Plain text", mime: "text/plain" } };

/** Both extensions keep the complete note source, including Markdown and front matter. */
export function noteCopy(path, text, format = "md") {
  const type = FORMATS[format];
  if (!type) throw new Error("Choose Markdown (.md) or plain text (.txt).");
  const base = String(path ?? "").split(/[\\/]/).at(-1)?.replace(/\.md$/i, "") || "Note";
  return { name: base + "." + format, mime: type.mime, label: type.label, extension: "." + format,
    blob: new Blob([toLf(text)], { type: type.mime + ";charset=utf-8" }) };
}

/** Invoke the picker directly from the click; downloads are the fallback when no picker is available. */
export async function saveNoteCopy(copy, { picker = globalThis.showSaveFilePicker?.bind(globalThis),
  document = globalThis.document, urls = globalThis.URL, later = globalThis.setTimeout } = {}) {
  if (picker) {
    let stream;
    try {
      const handle = await picker({ suggestedName: copy.name,
        types: [{ description: copy.label, accept: { [copy.mime]: [copy.extension] } }], excludeAcceptAllOption: true });
      stream = await handle.createWritable();
      await stream.write(copy.blob);
      await stream.close();
      return "saved";
    } catch (error) {
      if (stream) { try { await stream.abort(); } catch { /* the browser may already have closed the stream */ } }
      if (error.name === "AbortError") return "cancelled";
      throw error;
    }
  }
  const url = urls.createObjectURL(copy.blob), link = document.createElement("a");
  try {
    link.href = url;
    link.download = copy.name;
    link.hidden = true;
    document.body.append(link);
    link.click();
  } finally {
    link.remove();
    // Give the browser time to consume the URL before releasing the Blob.
    later(() => urls.revokeObjectURL(url), 30000);
  }
  return "downloaded";
}
