import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { SETTINGS_TABS, settingsTab, tabForKey } from "../src/settings-tabs.js";

test("Settings has five tabs: Vaults, Look, GitHub, This device and About", () => {
  assert.deepEqual(SETTINGS_TABS.map((t) => t.label), ["Vaults", "Look", "GitHub", "This device", "About"]);
  assert.equal(new Set(SETTINGS_TABS.map((t) => t.id)).size, SETTINGS_TABS.length);
  const icons = readFileSync(new URL("../tools/vendor/entry.js", import.meta.url), "utf8");
  for (const t of SETTINGS_TABS) assert.match(icons, new RegExp(`\\b${t.icon}: `), `the ${t.icon} icon exists`);
});

test("the tab Settings opens on", () => {
  assert.equal(settingsTab(), "vaults", "the first, to start with");
  assert.equal(settingsTab({ asked: "look" }), "look", "the address names one");
  assert.equal(settingsTab({ asked: "look", adding: true }), "look", "the address wins");
  assert.equal(settingsTab({ asked: "nope", last: "device" }), "device", "an unknown tab is ignored");
  assert.equal(settingsTab({ adding: true, last: "about" }), "vaults", "adding a repo");
  assert.equal(settingsTab({ fields: true, last: "look" }), "vaults", "Task fields");
  assert.equal(settingsTab({ tokenOwner: "acme", last: "look" }), "github", "a token for another owner");
  assert.equal(settingsTab({ last: "device" }), "device", "redrawn after a change: stays on its tab");
  assert.equal(settingsTab({ last: "gone" }), "vaults");
});

test("switching tabs with the keyboard", () => {
  assert.equal(tabForKey("vaults", "ArrowRight"), "look");
  assert.equal(tabForKey("look", "ArrowLeft"), "vaults");
  assert.equal(tabForKey("about", "ArrowRight"), "vaults", "round the end");
  assert.equal(tabForKey("vaults", "ArrowLeft"), "about", "round the start");
  assert.equal(tabForKey("github", "Home"), "vaults");
  assert.equal(tabForKey("github", "End"), "about");
  assert.equal(tabForKey("github", "Enter"), null, "other keys do nothing");
  assert.equal(tabForKey("gone", "ArrowRight"), null);
});
