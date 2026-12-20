import { test } from "node:test";
import assert from "node:assert/strict";
import { noteCopy, saveNoteCopy } from "../src/note-export.js";

test("note copies preserve Unicode source and properties, normalize LF and use the selected extension", async () => {
  const source = "---\r\nname: caf\u00e9\r\n---\r\n# Ideas \ud83c\udf4b\r\n**Keep Markdown**\r\n";
  for (const format of ["md", "txt"]) {
    const copy = noteCopy("Notes/Caf\u00e9.MD", source, format);
    assert.equal(copy.name, "Caf\u00e9." + format);
    assert.equal(await copy.blob.text(), source.replaceAll("\r\n", "\n"));
    assert.equal(copy.blob.type, (format === "md" ? "text/markdown" : "text/plain") + ";charset=utf-8");
    assert.equal(new Uint8Array(await copy.blob.arrayBuffer())[0], 45, "no encoding marker is added to the source");
  }
  assert.equal(noteCopy("", "").name, "Note.md");
  assert.throws(() => noteCopy("Note.md", "text", "pdf"), /Choose Markdown/);
});

test("native picker starts synchronously and writes one complete UTF-8 Blob before closing", async () => {
  const calls = [], copy = noteCopy("Note.md", "Unsaved \u03bb", "txt");
  const pending = saveNoteCopy(copy, { picker: async options => {
    calls.push(options);
    return { createWritable: async () => ({ write: async blob => calls.push(await blob.text()), close: async () => calls.push("closed") }) };
  } });
  assert.equal(calls.length, 1, "the picker receives the originating click before an await");
  assert.equal(await pending, "saved");
  assert.deepEqual(calls[0], { suggestedName: "Note.txt", types: [{ description: "Plain text", accept: { "text/plain": [".txt"] } }], excludeAcceptAllOption: true });
  assert.deepEqual(calls.slice(1), ["Unsaved \u03bb", "closed"]);
});

test("picker cancellation is explicit and other picker errors remain errors", async () => {
  const copy = noteCopy("Note.md", "Unchanged");
  assert.equal(await saveNoteCopy(copy, { picker: async () => { throw new DOMException("Cancelled", "AbortError"); } }), "cancelled");
  await assert.rejects(saveNoteCopy(copy, { picker: async () => { throw new Error("Permission denied"); } }), /Permission denied/);
});

test("a failed write aborts the partial copy and never reports success", async () => {
  const calls = [];
  await assert.rejects(saveNoteCopy(noteCopy("Note.md", "text"), { picker: async () => ({ createWritable: async () => ({
    write: async () => { calls.push("write"); throw new Error("Disk full"); }, close: async () => calls.push("close"), abort: async () => calls.push("abort"),
  }) }) }), /Disk full/);
  assert.deepEqual(calls, ["write", "abort"]);
});

test("download fallback uses the chosen name, retains UTF-8 bytes and releases its temporary URL later", async () => {
  const calls = [], link = { click() { calls.push("click"); }, remove() { calls.push("remove"); } };
  let downloaded, release;
  const copy = noteCopy("Note.md", "Local \u00e9", "txt");
  assert.equal(await saveNoteCopy(copy, { picker: null, document: { createElement: tag => { assert.equal(tag, "a"); return link; }, body: { append: a => assert.equal(a, link) } },
    urls: { createObjectURL: blob => { downloaded = blob; return "blob:copy"; }, revokeObjectURL: url => calls.push(url) },
    later: (callback, delay) => { assert.ok(delay > 0); release = callback; },
  }), "downloaded");
  assert.equal(link.download, "Note.txt"); assert.equal(link.href, "blob:copy");
  assert.equal(await downloaded.text(), "Local \u00e9");
  assert.deepEqual(calls, ["click", "remove"]); release(); assert.equal(calls.at(-1), "blob:copy");
});
