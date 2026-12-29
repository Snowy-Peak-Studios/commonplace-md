import test from "node:test";
import assert from "node:assert/strict";
import { missesText } from "../src/html-page.js";

test("one line says what doesn't work in a page, or nothing", () => {
  assert.equal(missesText({ html: "<p>", scripts: false, files: false, links: false }), "");
  assert.match(missesText({ html: "<p>", scripts: true }), /on this page: scripts\.$/);
  assert.match(missesText({ html: "<p>", scripts: true, links: true }), /: scripts and links to other pages\.$/);
  assert.match(missesText({ html: "<p>", scripts: true, files: true, links: true }), /: scripts, its own fonts and files from outside it, links to other pages\.$/);
  assert.match(missesText({ html: null, big: true }), /too big.*press Edit or Source/);
  assert.match(missesText({ html: null }), /can't be shown safely/);
});
