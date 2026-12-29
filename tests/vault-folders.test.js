import { test } from "node:test";
import assert from "node:assert/strict";
import { readVaultFolders, folderNameProblem, addFolder, renameFolder, removeFolder, moveVault, forgetVaults, groupVaults } from "../src/vault-folders.js";

const repos = ["home", "work", "team"].map((id) => ({ id, label: id }));
const ids = (state) => { const g = groupVaults(repos, state); return [g.loose.map((r) => r.id), ...g.folders.map((f) => [f.name, ...f.repos.map((r) => r.id)])]; };

test("folders are made, renamed and removed, and the vaults stay", () => {
  let s = readVaultFolders(null);
  assert.deepEqual(ids(s), [["home", "work", "team"]], "no folders: the list as it always was");
  s = addFolder(s, "  My   jobs ");
  assert.deepEqual(ids(s), [["home", "work", "team"], ["My jobs"]], "an empty folder is kept");
  s = moveVault(moveVault(s, "team", "My jobs"), "work", "My jobs");
  assert.deepEqual(ids(s), [["home"], ["My jobs", "work", "team"]], "in the list's own order");
  s = renameFolder(s, "My jobs", "Jobs");
  assert.deepEqual(ids(s), [["home"], ["Jobs", "work", "team"]]);
  assert.deepEqual(ids(moveVault(s, "work", "")), [["home", "work"], ["Jobs", "team"]]);
  s = removeFolder(s, "Jobs");
  assert.deepEqual(s, { folders: [], of: {} });
  assert.deepEqual(ids(s), [["home", "work", "team"]]);
});

test("a removed vault's folder is forgotten, the others stay", () => {
  const s = moveVault(moveVault(addFolder(readVaultFolders(), "Jobs"), "work", "Jobs"), "team", "Jobs");
  assert.deepEqual(forgetVaults(s, ["work", "other"]), { folders: ["Jobs"], of: { team: "Jobs" } });
});

test("a folder needs a name of its own", () => {
  const s = addFolder(addFolder(readVaultFolders(), "Work"), "Home");
  assert.match(folderNameProblem(s, "  "), /Type a name/);
  assert.match(folderNameProblem(s, "x".repeat(41)), /at most 40/);
  assert.match(folderNameProblem(s, "work"), /already/);
  assert.match(folderNameProblem(s, "work", "Home"), /already/);
  assert.equal(folderNameProblem(s, "work", "Work"), "", "its own name in other letters is fine");
  assert.equal(folderNameProblem(s, "Garden"), "");
});

test("odd stored folders never hide a vault", () => {
  for (const bad of [undefined, 3, "x", [], { folders: "x", of: 3 }, { folders: [1, null, ""], of: { home: "Gone" } }, { of: { home: "Work" } }]) {
    assert.deepEqual(ids(readVaultFolders(bad)), [["home", "work", "team"]], JSON.stringify(bad));
  }
  assert.deepEqual(readVaultFolders({ folders: ["A", "a", " A "], of: { x: "A", y: "a" } }), { folders: ["A"], of: { x: "A" } });
  const odd = JSON.parse('{"folders":["constructor"],"of":{"__proto__":"constructor"}}');
  assert.deepEqual(groupVaults([{ id: "__proto__" }, { id: "toString" }], readVaultFolders(odd)), { loose: [{ id: "toString" }], folders: [{ name: "constructor", repos: [{ id: "__proto__" }] }] });
});
