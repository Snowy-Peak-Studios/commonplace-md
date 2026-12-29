import { test } from "node:test";
import assert from "node:assert/strict";
import { fitWithin, shownAs, readPicture, OWN_ART_LIMIT } from "../src/own-art.js";

test("a picture is made to fit, and never larger", () => {
  assert.deepEqual(fitWithin(4000, 3000, [720, 480]), [640, 480]);
  assert.deepEqual(fitWithin(100, 50, [720, 480]), [100, 50]);
  assert.deepEqual(fitWithin(10000, 1, [720, 480]), [720, 1], "a line keeps a pixel");
});

test("small pixel art grows by whole steps and stays sharp; a photo is smooth", () => {
  assert.deepEqual(shownAs("loading", 48, 46), { w: 144, h: 138, sharp: true });
  assert.deepEqual(shownAs("loading", 720, 480), { w: 240, h: 160, sharp: false });
  assert.deepEqual(shownAs("loading", 200, 100), { w: 200, h: 100, sharp: false });
  assert.equal(shownAs("strip", 140, 32).sharp, true);
  assert.equal(shownAs("strip", 1120, 840).sharp, false);
});

test("a file that can't be a picture is refused in plain words", async () => {
  await assert.rejects(readPicture({ size: OWN_ART_LIMIT + 1 }, "strip"), /larger than 25 MB/);
  await assert.rejects(readPicture(new Blob(["not a picture"]), "strip"), /can't read that file as a picture/);
});
