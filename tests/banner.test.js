import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { BANNERS_FILE, bannerValue, fetchBanners, pictureValue, readBanners } from "../src/banner.js";
import { withBanner } from "../src/vault.js";
import { noteProps } from "../src/bases.js";

const root = new URL("../", import.meta.url);
const listed = JSON.parse(readFileSync(new URL(BANNERS_FILE, root), "utf8"));

test("every ready-made banner is whole: a name, a label, and both pictures at 480 x 72", () => {
  const banners = readBanners(listed);
  assert.equal(banners.length, listed.length);
  for (const b of banners) for (const file of [b.light, b.dark]) {
    assert.ok(existsSync(new URL(file, root)), file);
    const png = readFileSync(new URL(file, root));
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [480, 72], file);
  }
});

test("entries of the list that aren't whole, or lead elsewhere, are left out", () => {
  const good = { name: "a-b", light: "a.png", dark: "b.png" };
  assert.deepEqual(readBanners([good]), [{ name: "a-b", label: "a-b", light: "icons/banners/a.png", dark: "icons/banners/b.png" }]);
  for (const bad of [null, {}, { ...good, name: "A b" }, { ...good, name: 3 }, { ...good, light: "../a.png" }, { ...good, dark: "https://x.test/a.png" }, { ...good, dark: "a.svg" }]) assert.deepEqual(readBanners([bad]), []);
  assert.equal(readBanners([good, good]).length, 1);
  for (const junk of [null, {}, "x", 3]) assert.deepEqual(readBanners(junk), []);
});

test("the list comes from the app's own site; one that isn't there is an error", async () => {
  let asked = "";
  const answer = (ok) => ({ base: "https://app.test/dev/", fetchFn: async (url) => { asked = String(url); return { ok, status: 404, json: async () => listed }; } });
  assert.equal((await fetchBanners(answer(true))).length, listed.length);
  assert.equal(asked, "https://app.test/dev/icons/banners/banners.json");
  await assert.rejects(fetchBanners(answer(false)), /404/);
  await assert.rejects(fetchBanners({ packed: {} }));
});

test("a banner property is a ready-made name or a picture in the vault", () => {
  const of = (line) => bannerValue(noteProps(`---\nbanner: ${line}\n---\n`).banner);
  assert.deepEqual(of("wiki-library"), { name: "wiki-library" });
  assert.deepEqual(of("Wiki-Library"), { name: "wiki-library" });
  for (const line of ['"[[lake.png]]"', "[[lake.png]]", '"![[lake.png]]"', '"[[lake.png|The lake]]"', "lake.png", '" lake.png "']) assert.deepEqual(of(line), { picture: "lake.png" }, line);
  assert.deepEqual(of("Pictures/My lake.JPG"), { picture: "Pictures/My lake.JPG" });
});

test("an address, or anything else, is no banner", () => {
  const of = (line) => bannerValue(noteProps(`---\nbanner: ${line}\n---\n`).banner);
  for (const line of ["https://x.test/a.png", "HTTP://x.test/a.png", "//x.test/a.png", '"\\\\\\\\x\\\\a.png"', "data:image/png;base64,AA", "blob:https://x.test/a.png", "javascript:x.png", '"[[https://x.test/a.png]]"', "[[https://x.test/a.png]]",
    "", "3", "true", "2026-01-01", "{a: 1}", "[a.png, b.png]", "[[a.png, b.png]]", '"[[Another note]]"', "notes.md", "two words", '"url(x)"', '"<img>"']) assert.equal(of(line), null, line);
  for (const raw of [undefined, null, 3, {}, [], [[]], [[3]]]) assert.equal(bannerValue(raw), null);
});

test("choosing a banner changes its line only, and removing it gives the note back", () => {
  const note = "---\n# mine\ntags: [a, b]\nrating: 4\n---\n\n# Trip\n\nbanner: not this\n";
  const set = withBanner(note, "wiki-map");
  assert.equal(set, note.replace("rating: 4\n", "rating: 4\nbanner: wiki-map\n"));
  assert.equal(withBanner(set, pictureValue("lake.png")), set.replace("banner: wiki-map", 'banner: "[[lake.png]]"'));
  assert.equal(withBanner(set, null), note);
  assert.equal(withBanner(note, null), note);
  const first = "---\nbanner: 'x\") y'\nrating: 4\n---\nText.\n";
  assert.equal(withBanner(first, "wiki-map"), "---\nbanner: wiki-map\nrating: 4\n---\nText.\n");
  assert.equal(withBanner(first, null), "---\nrating: 4\n---\nText.\n");
  assert.equal(withBanner("---\nbanner:\n  - a\n  - b\nrating: 4\n---\n", null), "---\nrating: 4\n---\n", "a value over several lines goes whole");
});

test("a note without properties gets them for its banner, and loses them with it", () => {
  const set = withBanner("# Trip\n", "wiki-map");
  assert.equal(set, "---\nbanner: wiki-map\n---\n# Trip\n");
  assert.equal(withBanner(set, null), "# Trip\n");
  assert.equal(withBanner("---\n---\nText.\n", null), "---\n---\nText.\n");
});
