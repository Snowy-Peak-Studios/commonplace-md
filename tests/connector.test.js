import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { options } from "../connector/options.mjs";
import { cleanPath, folderStorage } from "../connector/storage.mjs";
import { accessSummary, allowedWrites, createTools, openVault } from "../connector/tools.mjs";
import { isoDate } from "../src/vault.js";

const today = isoDate();
const files = {
  ".commonplace.json": JSON.stringify({
    label: "Test vault", folder: "Wiki", inbox: "Notes/Inbox.md", inboxes: "Notes/Inboxes",
    tasks: { fields: { sprint: { on: true, folder: "Sprints" }, reviewer: { on: true } } },
  }),
  "README.md": "Outside the vault folder: pineapple",
  "Wiki/Home.md": "# Home\n\nThe garden plan lives here.\n",
  "Wiki/.trash/Home.md": "# Old home\n\nThe garden plan was here.\n",
  "Wiki/Notes/Inbox.md": "---\nowner: Ada Example\n---\n\n# Inbox\n\n```new-tasks\n- Water the ferns\n```\n",
  "Wiki/Notes/Inboxes/Ben Sample.md": "---\nowner: Ben Sample\ngithub: ben-sample\n---\n\n# Ben\n",
  "Wiki/Sprints/Sprint 1.md": `---\nstart: ${today}\nend: 2999-01-01\n---\n`,
  "Wiki/Tasks/Free one.md": "---\nid: T-3\nstatus: To Do\npriority: High\n---\n\n# Free one\n\n```comments\n```\n",
  "Wiki/Tasks/Taken.md": "---\nid: T-2\nstatus: In Progress\nassignee: Ben Sample (Codex)\n---\n",
  "Wiki/Tasks/Mine to review.md": "---\nid: T-1\nstatus: Testing\nassignee: Ben Sample\nreviewer: Ada Example\n---\n",
  "Wiki/Tasks/Asked.md": "---\nid: T-4\nstatus: To Do\nrequested_by: Ada Example\nquestion: Which pot?\n---\n",
  "Wiki/Tasks/Big.md": "---\nid: T-5\nstatus: To Do\ntype: Epic\n---\n",
  "Wiki/Tasks/Old.md": "---\nid: T-0\nstatus: Done\n---\n",
  "Wiki/Tasks/Same files.md": "---\nid: T-6\nstatus: To Do\n---\n\n```assets\nsrc/app.js\n```\n",
  "Wiki/Tasks/Busy.md": "---\nid: T-7\nstatus: In Progress\nassignee: Ben Sample\n---\n\n```assets\nsrc/\n```\n",
};

let root, tools;
const env = { COMMONPLACE_NAME: "Ada Example", COMMONPLACE_LOGIN: "ada-example" };
const tool = (name) => tools.find((t) => t.name === name);
const run = (name, args = {}) => tool(name).run(args);
const read = (path) => readFile(join(root, path), "utf8");

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "cp-connector-"));
  for (const [path, text] of Object.entries(files)) {
    await mkdir(join(root, path, ".."), { recursive: true });
    await writeFile(join(root, path), text);
  }
  tools = createTools(openVault(folderStorage(root), env));
});

test("paths outside the vault are refused", () => {
  for (const bad of ["../x.md", "a/../../x.md", ".git/config", "C:/x.md", ""]) assert.throws(() => cleanPath(bad));
  assert.equal(cleanPath("\\Wiki\\Home.md"), "Wiki/Home.md");
});

test("vault_info reads the settings file and says who the connector acts for", async () => {
  const info = await run("vault_info");
  assert.equal(info.label, "Test vault");
  assert.equal(info.folder, "Wiki");
  assert.deepEqual(info.you, { name: "Ada Example", login: "ada-example" });
  assert.ok(info.task_fields.some((f) => f.field === "status" && f.values.includes("Paused")));
});

test("find_notes searches only inside the vault folder, not in hidden folders", async () => {
  assert.deepEqual((await run("find_notes", { query: "garden plan" })).notes.map((n) => n.path), ["Home.md"]);
  assert.equal((await run("find_notes", { query: "pineapple" })).count, 0);
});

test("find_notes adds notes with only some of the words, marked, after the full matches", async () => {
  await writeFile(join(root, "Wiki/Garden.md"), "# Garden\n\nWhere the plan for spring goes.\n");
  await writeFile(join(root, "Wiki/Spring.md"), "# Spring\n\nNothing yet.\nThe garden opens in April.\n");
  const { count, notes } = await run("find_notes", { query: "garden Plan garden" });
  assert.equal(count, 2, "only the full matches are counted");
  assert.deepEqual(notes, [
    { path: "Garden.md", line: "# Garden" }, { path: "Home.md", line: "The garden plan lives here." },
    { path: "Spring.md", line: "The garden opens in April.", missing: ["plan"] },
  ]);
  assert.deepEqual((await run("find_notes", { query: "garden plan", limit: 2 })).notes.map((n) => n.path), ["Garden.md", "Home.md"], "the limit holds for both");
  assert.deepEqual((await run("find_notes", { query: "april pineapple" })), { count: 0, notes: [{ path: "Spring.md", line: "The garden opens in April.", missing: ["pineapple"] }] });
  // A rarer word counts for more, and a word most notes have is no reason to give a note.
  for (let i = 0; i < 30; i++) await writeFile(join(root, `Wiki/Filler ${i}.md`), "With the usual words.\n");
  const near = (await run("find_notes", { query: "the april pineapple" })).notes;
  assert.deepEqual(near, [{ path: "Spring.md", line: "The garden opens in April.", missing: ["pineapple"] }]);
  const usual = await run("find_notes", { query: "usual pineapple" });
  assert.deepEqual([usual.count, usual.notes.length, usual.notes[0].line], [0, 10, "With the usual words."], "a common word is still better than nothing");
  for (let i = 0; i < 15; i++) await writeFile(join(root, `Wiki/Fern ${i}.md`), "Fern.\n");
  const many = await run("find_notes", { query: "fern april" });
  assert.deepEqual([many.count, many.notes.length, many.notes[0].path], [0, 10, "Spring.md"]);
});

test("read_note and read_task find a note by path, name or ID", async () => {
  assert.equal((await run("read_note", { note: "Home" })).path, "Home.md");
  assert.equal((await run("read_task", { task: "t-3" })).path, "Tasks/Free one.md");
  assert.equal((await run("read_task", { task: "Taken" })).properties.id, "T-2");
  await assert.rejects(run("read_task", { task: "T-99" }), /No task T-99/);
});

test("list_tasks lists open tasks like the Backlog page, with filters", async () => {
  const ids = async (args) => (await run("list_tasks", args)).tasks.map((t) => t.id);
  assert.deepEqual(await ids({}), ["T-3", "T-6", "T-5", "T-4", "T-7", "T-2", "T-1"]); // the High one first
  assert.deepEqual(await ids({ statuses: ["testing"] }), ["T-1"]);
  assert.deepEqual(await ids({ assignee: "Ben Sample" }), ["T-7", "T-2", "T-1"]);
  assert.ok((await ids({ done: true })).includes("T-0"));
});

test("my_inbox gathers reviews, questions, new-task lines and free tasks", async () => {
  const box = await run("my_inbox");
  assert.equal(box.inbox, "Notes/Inbox.md");
  assert.deepEqual(box.to_review.map((t) => t.id), ["T-1"]);
  assert.deepEqual(box.questions.map((t) => [t.id, t.question]), [["T-4", "Which pot?"]]);
  assert.deepEqual(box.new_task_lines, [{ note: "Notes/Inbox.md", items: ["Water the ferns"] }]);
  assert.deepEqual(box.free_tasks.map((t) => t.id), ["T-3", "T-6", "T-4"]);
});

test("add_to_inbox adds lines to the own inbox's box, or a new box in someone else's", async () => {
  await run("add_to_inbox", { lines: ["Repot the basil", "Buy\nsoil"] });
  assert.match(await read("Wiki/Notes/Inbox.md"), /- Water the ferns\n- Repot the basil\n- Buy soil\n```/);
  await run("add_to_inbox", { lines: ["Check the hose"], person: "ben-sample" });
  assert.match(await read("Wiki/Notes/Inboxes/Ben Sample.md"), /```new-tasks\nowner: Ben Sample\n- Check the hose\n```\n$/);
  await assert.rejects(run("add_to_inbox", { lines: ["x"], person: "Nobody Here" }), /No inbox/);
});

test("comment_on_task signs the comment with the login", async () => {
  await run("comment_on_task", { task: "T-3", comment: "Started on it." });
  assert.match(await read("Wiki/Tasks/Free one.md"), /```comments\n- \*\*ada-example\*\* · \d{4}-\d\d-\d\d \d\d:\d\d UTC\n\n {4}Started on it\.\n```/);
  await assert.rejects(run("comment_on_task", { task: "T-2", comment: "Hi" }), /no comments box/);
});

test("claim_task claims a free task for the agent and puts it in the current sprint", async () => {
  const res = await run("claim_task", { task: "T-3", agent: "Claude" });
  assert.equal(res.assignee, "Ada Example (Claude)");
  const text = await read("Wiki/Tasks/Free one.md");
  assert.match(text, /status: In Progress/);
  assert.match(text, /assignee: Ada Example \(Claude\)/);
  assert.match(text, /sprint: "\[\[Sprint 1\]\]"/);
  assert.equal((await run("claim_task", { task: "T-3", agent: "Claude" })).saved, false);
});

test("claim_task refuses someone else's task, an epic and finished work", async () => {
  await assert.rejects(run("claim_task", { task: "T-2", agent: "Claude" }), /Ben Sample \(Codex\)'s/);
  await assert.rejects(run("claim_task", { task: "T-5", agent: "Claude" }), /epic/);
  await assert.rejects(run("claim_task", { task: "T-0", agent: "Claude" }), /nothing to claim/);
  await assert.rejects(run("claim_task", { task: "T-1", agent: "Claude" }), /nothing to claim/);
});

test("claim_task asks again when other tasks in progress plan to change the same files", async () => {
  await assert.rejects(run("claim_task", { task: "T-6", agent: "Claude" }), /src\/app\.js: T-7 \(In Progress, Ben Sample\)/);
  assert.equal((await run("claim_task", { task: "T-6", agent: "Claude", anyway: true })).assignee, "Ada Example (Claude)");
});

/** A small garden vault around one task, for related_notes. */
async function gardenVault() {
  const write = (path, body) => mkdir(join(root, "Wiki", path, ".."), { recursive: true }).then(() => writeFile(join(root, "Wiki", path), body));
  for (let i = 0; i < 20; i++) await write(`Filler ${i}.md`, `# Filler ${i}\n\nOther usual things number${"abcdefghijklmnopqrst"[i]}.\n`);
  await write("Tasks/Rain barrel.md", "---\nid: T-9\nstatus: To Do\n---\n\n# T-9 Rain barrel\n\nCollect rain water for the tomatoes behind the greenhouse. See [[Tools]].\n\n```task-history\n- zebra\n```\n");
  await write("Water.md", "# Water\n\n## Winter\n\nEmpty the pipes, drain everything, close the tap.\n\n## Summer: rain\n\nRain water from the barrel goes to the tomatoes.\n");
  await write("Tools.md", "# Tools\n\nBarrel, greenhouse, rain, tomatoes, water.\n");
  await write("Zebra.md", "# Zebra\n\nzebra collect\n");
  await write("Templates/Rain.md", "rain water barrel tomatoes greenhouse\n");
  await write("Notes/Inboxes/Ben Sample.md", "---\nowner: Ben Sample\ngithub: ben-sample\n---\n\nrain water barrel tomatoes\n");
  await write("Tasks/Greenhouse.md", "---\nid: T-8\nstatus: Done\n---\n\nThe greenhouse keeps the tomatoes dry.\n");
  await write("Decisions.md", "# Decisions\n\n## 2026-03-01\n\n- **Rain water only** for tomatoes: the barrel behind the greenhouse, to collect it.\n  Tap water costs too much.\n- **Blue pots.** Nobody liked red.\n\n```\n- rain water barrel tomatoes greenhouse collect\n```\n");
}

test("related_notes suggests pages, tasks and single decisions, with the words they share", async () => {
  await gardenVault();
  const r = await run("related_notes", { task: "T-9" });
  assert.deepEqual([r.task, r.saved_now], ["Tasks/Rain barrel.md", []]);
  assert.deepEqual(r.pages.map((p) => p.link), ["[[Water#Summer: rain]]"], "the part that fits; not the linked note, a template, an inbox, or a word from the task's history");
  assert.ok(r.pages[0].shared.includes("barrel"));
  assert.deepEqual(r.tasks.map((t) => t.link), ["[[Greenhouse]]"]);
  assert.deepEqual(r.decisions.map((d) => d.link), ["[[Decisions#2026-03-01|Rain water only]]"], "not the other one, nor the example");
  assert.match(r.decisions[0].decision, /^Rain water only for tomatoes/);
  assert.ok(!JSON.stringify(r).includes("score"));
  await writeFile(join(root, "Wiki/Decision - barrel.md"), "# The barrel\n\nCollect rain water for the tomatoes behind the greenhouse in a barrel.\n");
  assert.ok((await run("related_notes", { task: "T-9" })).pages.some((p) => p.link === "[[Decision - barrel]]"), "a note about one decision is a page");
  assert.deepEqual(await run("related_notes", { task: "T-0" }), { task: "Tasks/Old.md", saved_now: [], pages: [], tasks: [], decisions: [] }, "an empty task gets nothing");
});

test("related_notes stays quick, and its links short, whatever a note holds", async () => {
  await gardenVault();
  const words = "garden rain water barrel tomatoes greenhouse collect";
  await writeFile(join(root, "Wiki/Odd.md"), `# a${" ".repeat(60000)}x\n\n## ${words} ${"long ".repeat(4000)}\n\n${words}\n`);
  await writeFile(join(root, "Wiki/Odd decisions.md"), `- ${words} ${"![[a|".repeat(20000)}\n- ${words} ${"[[".repeat(20000)}\n`);
  await writeFile(join(root, "Wiki/Tasks/Odd.md"), `---\nid: T-12\nstatus: To Do\n---\n\n${words}\n${"[[".repeat(20000)}\n`);
  const start = performance.now(), r = await run("related_notes", { task: "T-12" });
  assert.ok(performance.now() - start < 3000, "no pattern takes ever longer");
  assert.ok(r.pages.some((p) => p.link === "[[Odd]]"), "a heading that's too long isn't in the link");
  assert.ok(r.decisions.length && JSON.stringify(r).length < 5000);
});

test("set_task_context saves the chosen links in the task, and an empty list clears them", async () => {
  await gardenVault();
  const saved = await run("set_task_context", { task: "T-9", notes: ["[[Decisions#2026-03-01|Rain water only]]", "water", "Water.md", " "] });
  assert.deepEqual(saved.context, ["[[Decisions#2026-03-01|Rain water only]]", "[[Water]]"]);
  const now = await read("Wiki/Tasks/Rain barrel.md");
  assert.match(now, /^context: \["\[\[Decisions#2026-03-01\|Rain water only\]\]", "\[\[Water\]\]"\]$/m);
  assert.match(now, /^id: T-9$/m);
  const again = await run("read_task", { task: "T-9" });
  assert.deepEqual(again.properties.context, saved.context);
  const more = await run("related_notes", { task: "T-9" });
  assert.deepEqual([more.saved_now, more.pages, more.decisions], [saved.context, [], []], "what's saved isn't suggested again");
  assert.equal((await run("set_task_context", { task: "T-9", notes: saved.context })).saved, false);
  await run("set_task_context", { task: "T-9", notes: [] });
  assert.deepEqual((await run("related_notes", { task: "T-9" })).saved_now, []);
});

test("set_task_context saves nothing when a link is wrong, or the task is someone else's", async () => {
  await gardenVault();
  await mkdir(join(root, "Wiki/Old"), { recursive: true });
  await writeFile(join(root, "Wiki/Old/Water.md"), "# Water\n");
  for (const f of ["Old", "Notes"]) await writeFile(join(root, `Wiki/${f}/Pump.md`), "# Pump\n");
  const before = await read("Wiki/Tasks/Rain barrel.md"), save = (notes, task = "T-9") => run("set_task_context", { task, notes, agent: "Claude" });
  await assert.rejects(save(["Tools", "Nowhere"]), /No note Nowhere/);
  await assert.rejects(save(["Pump"]), /More than one note is called Pump/);
  for (const bad of ["[[Tools]] [[Home]]", "[[Tools\nstatus: Done]]", "Tools\nstatus: Done", "[[#Here]]", "../README"]) await assert.rejects(save([bad]), undefined, bad);
  assert.equal(await read("Wiki/Tasks/Rain barrel.md"), before);
  assert.deepEqual((await save(["Old/Water", "[[Tools#A \"b\": c|it's]]"])).context, ["[[Old/Water]]", "[[Tools#A \"b\": c|it's]]"]);
  assert.deepEqual((await run("read_task", { task: "T-9" })).properties.context, ["[[Old/Water]]", "[[Tools#A \"b\": c|it's]]"]);
  await assert.rejects(save(["Home"], "T-2"), /claimed by Ben Sample/);
  await writeFile(join(root, "Wiki/Tasks/By hand.md"), "---\nid: T-11\nstatus: To Do\ncontext: [[Water]]\n---\n");
  assert.deepEqual((await run("related_notes", { task: "T-11" })).saved_now, ["[[Water]]"], "a link without quotes is a link too");
  assert.deepEqual((await save(["Home"], "T-11")).context, ["[[Home]]"]);
  await writeFile(join(root, "Wiki/Tasks/Own use.md"), "---\nid: T-10\nstatus: To Do\ncontext: at home\n---\n");
  await assert.rejects(save(["Home"], "T-10"), /for something else/);
  assert.match(await read("Wiki/Tasks/Own use.md"), /^context: at home$/m);
});

test("set_task_status uses the vault's statuses and pauses like the app", async () => {
  await assert.rejects(run("set_task_status", { task: "T-3", status: "Someday" }), /isn't a status here/);
  await run("set_task_status", { task: "T-3", status: "paused" });
  let text = await read("Wiki/Tasks/Free one.md");
  assert.match(text, /status: Paused/);
  assert.match(text, /paused_from: To Do/);
  await run("set_task_status", { task: "T-3", status: "To Do" });
  text = await read("Wiki/Tasks/Free one.md");
  assert.match(text, /status: To Do/);
  assert.doesNotMatch(text, /paused_from: To Do/);
  assert.match(text, /paused_minutes: 0/);
});

test("a save is refused when the note changed after it was read", async () => {
  const storage = folderStorage(root);
  const before = await storage.read("Wiki/Home.md");
  await writeFile(join(root, "Wiki/Home.md"), "# Changed\n");
  await assert.rejects(storage.write("Wiki/Home.md", "# Mine\n", before.sha), /changed since/);
});


test("unknown identity cannot inherit the default inbox owner or write", async () => {
  tools = createTools(openVault(folderStorage(root), {}));
  assert.deepEqual((await run("vault_info")).you, { name: "", login: "" });
  for (const [name, args] of [
    ["add_to_inbox", { lines: ["x"] }],
    ["claim_task", { task: "T-3", agent: "Claude" }],
    ["set_task_status", { task: "T-3", status: "In Progress" }],
    ["comment_on_task", { task: "T-3", comment: "x" }],
  ]) await assert.rejects(run(name, args), /COMMONPLACE_/);
  assert.equal(await read("Wiki/Tasks/Free one.md"), files["Wiki/Tasks/Free one.md"]);
  assert.equal(await read("Wiki/Notes/Inbox.md"), files["Wiki/Notes/Inbox.md"]);
});

test("unmatched login never inherits the default inbox or owner", async () => {
  tools = createTools(openVault(folderStorage(root), { COMMONPLACE_LOGIN: "visitor" }));
  assert.deepEqual((await run("vault_info")).you, { name: "", login: "visitor" });
  assert.equal((await run("my_inbox")).inbox, "");
  await assert.rejects(run("add_to_inbox", { lines: ["x"] }), /No inbox/);
});

test("identity matching refuses conflicting name/login and duplicate inboxes", async () => {
  tools = createTools(openVault(folderStorage(root), {
    COMMONPLACE_NAME: "Ada Example", COMMONPLACE_LOGIN: "ben-sample",
  }));
  await assert.rejects(run("claim_task", { task: "T-3", agent: "Claude" }), /identity/i);
  await writeFile(join(root, "Wiki/Notes/Inboxes/Duplicate.md"),
    "---\nowner: Ben Sample\ngithub: ben-sample\n---\n");
  tools = createTools(openVault(folderStorage(root), { COMMONPLACE_LOGIN: "ben-sample" }));
  await assert.rejects(run("add_to_inbox", { lines: ["x"] }), /ambiguous/i);
});

test("different agents cannot replace claims or change their status", async () => {
  await run("claim_task", { task: "T-3", agent: "Codex" });
  const before = await read("Wiki/Tasks/Free one.md");
  await assert.rejects(run("claim_task", { task: "T-3", agent: "Claude", anyway: true }), /ask/i);
  await assert.rejects(run("set_task_status", { task: "T-3", status: "Paused", agent: "Claude" }), /handoff/i);
  await assert.rejects(run("set_task_status", { task: "T-3", status: "Paused" }), /handoff/i);
  assert.equal(await read("Wiki/Tasks/Free one.md"), before);
  await run("set_task_status", { task: "T-3", status: "Paused", agent: "Codex" });
});

test("explicit local name and uniquely matched login remain supported", async () => {
  tools = createTools(openVault(folderStorage(root), { COMMONPLACE_NAME: "Local Example" }));
  assert.equal((await run("claim_task", { task: "T-3", agent: "Claude" })).assignee, "Local Example (Claude)");
  tools = createTools(openVault(folderStorage(root), { COMMONPLACE_LOGIN: "ben-sample" }));
  assert.deepEqual((await run("vault_info")).you, { name: "Ben Sample", login: "ben-sample" });
});


test("login-only duplicate owners refuse attributed writes without changing notes", async () => {
  await writeFile(join(root, "Wiki/Notes/Inboxes/Duplicate.md"),
    "---\nowner: Ben Sample\ngithub: another-login\n---\n");
  tools = createTools(openVault(folderStorage(root), { COMMONPLACE_LOGIN: "ben-sample" }));
  const before = await read("Wiki/Tasks/Free one.md");
  for (const [name, args] of [
    ["claim_task", { task: "T-3", agent: "Claude" }],
    ["set_task_status", { task: "T-3", status: "In Progress" }],
    ["comment_on_task", { task: "T-3", comment: "x" }],
  ]) await assert.rejects(run(name, args), /ambiguous/i);
  assert.equal(await read("Wiki/Tasks/Free one.md"), before);
});

test("authenticated storage login resolves a unique inbox owner", async () => {
  const storage = folderStorage(root);
  storage.login = async () => "ben-sample";
  tools = createTools(openVault(storage, {}));
  assert.deepEqual((await run("vault_info")).you, { name: "Ben Sample", login: "ben-sample" });
  assert.equal((await run("claim_task", { task: "T-3", agent: "Claude" })).assignee, "Ben Sample (Claude)");
});


test("explicit reviewer may complete human-assigned review tasks but cannot reopen them", async () => {
  const before = await read("Wiki/Tasks/Mine to review.md");
  await assert.rejects(run("set_task_status", { task: "T-1", status: "In Progress" }), /handoff/i);
  assert.equal(await read("Wiki/Tasks/Mine to review.md"), before);
  await run("set_task_status", { task: "T-1", status: "Done" });
  assert.match(await read("Wiki/Tasks/Mine to review.md"), /status: Done/);
  assert.match(await read("Wiki/Tasks/Mine to review.md"), /assignee: Ben Sample/);
});

test("review completion refuses non-reviewers and tasks claimed by another agent", async () => {
  const before = await read("Wiki/Tasks/Mine to review.md");
  tools = createTools(openVault(folderStorage(root), { COMMONPLACE_NAME: "Local Example" }));
  await assert.rejects(run("set_task_status", { task: "T-1", status: "Done" }), /handoff/i);
  assert.equal(await read("Wiki/Tasks/Mine to review.md"), before);
  await writeFile(join(root, "Wiki/Tasks/Mine to review.md"), before.replace("assignee: Ben Sample", "assignee: Ben Sample (Codex)"));
  tools = createTools(openVault(folderStorage(root), env));
  const claimed = await read("Wiki/Tasks/Mine to review.md");
  await assert.rejects(run("set_task_status", { task: "T-1", status: "Done", agent: "Claude" }), /handoff/i);
  assert.equal(await read("Wiki/Tasks/Mine to review.md"), claimed);
});

// The one-click install: the pack flow must keep working on every supported Node 20, so the bundle's
// staging is tested directly and the pieces that once made the install Node-dependent are guarded: the packer
// version is pinned in the repo (no floating range resolved at pack time) and every locked runtime dependency
// must admit Node 20 in its engines.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { stageBundle } from "../connector/pack.mjs";

const connectorDir = fileURLToPath(new URL("../connector/", import.meta.url));

test("pack staging copies the bundle's files and stamps the manifest version", async () => {
  const dir = await mkdtemp(join(tmpdir(), "cp-pack-"));
  try {
    const stageDir = join(dir, "bundle");
    const version = stageBundle(stageDir);
    const pkg = JSON.parse(readFileSync(join(connectorDir, "package.json"), "utf8"));
    assert.equal(version, pkg.version);
    for (const f of ["connector/server.mjs", "connector/options.mjs", "connector/tools.mjs", "connector/related.mjs", "connector/storage.mjs", "connector/package.json", "connector/package-lock.json", "src/vault.js", "src/bases.js", "src/task-pause.js", "src/github.js", "vendor/vendor.js", "vendor/LICENSES.md", "LICENSE", "icons/icon-512.png"]) {
      const copied = f === "icons/icon-512.png" ? "icon.png" : f;
      assert.equal(await readFile(join(stageDir, copied), "utf8"), readFileSync(join(connectorDir, "..", f), "utf8"), copied);
    }
    const manifest = JSON.parse(await readFile(join(stageDir, "manifest.json"), "utf8"));
    assert.equal(manifest.version, pkg.version);
    assert.equal(manifest.compatibility.runtimes.node, ">=20");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("the packer is pinned in the repo and packed without a floating range", () => {
  const pkg = JSON.parse(readFileSync(join(connectorDir, "package.json"), "utf8"));
  const pinned = pkg.devDependencies["@anthropic-ai/mcpb"];
  assert.ok(pinned && /^\d+\.\d+\.\d+$/.test(pinned), `expected an exact @anthropic-ai/mcpb version, got ${pinned}`);
  const source = readFileSync(join(connectorDir, "pack.mjs"), "utf8");
  assert.ok(source.includes("npx --no-install mcpb pack"), "pack.mjs must run the pinned local packer");
  assert.ok(!source.includes("@anthropic-ai/mcpb@"), "pack.mjs must not resolve the packer from a floating range");
});

/** True when an npm engines range admits Node 20.0.0 (the comparators npm actually uses in lockfiles). */
function allowsNode20(range) {
  const v = [20, 0, 0];
  const num = (s) => (s && s !== "x" && s !== "*" ? Number(s) : 0);
  const cmp = (a, b) => (a[0] - b[0]) || (a[1] - b[1]) || (a[2] - b[2]);
  const one = (token) => {
    const m = /^(\^|~|>=|<=|>|<|=)?\s*v?(\d+)(?:\.(\d+|x|\*))?(?:\.(\d+|x|\*))?$/i.exec(token.trim());
    if (!m) return true; // unusual syntax (e.g. a prerelease range): not a Node floor we can judge
    const [, op = "=", maj, min = "0", pat = "0"] = m;
    const lo = [Number(maj), num(min), num(pat)];
    const c = cmp(v, lo);
    if (op === ">=") return c >= 0;
    if (op === ">") return c > 0;
    if (op === "<=") return c <= 0;
    if (op === "<") return c < 0;
    if (op === "^") {
      const upper = min === "0" || min === "x" || min === "*" ? [Number(maj) + 1, 0, 0] : [Number(maj), num(min) + 1, 0];
      return c >= 0 && cmp(v, upper) < 0;
    }
    if (op === "~") {
      const upper = min === "x" || min === "*" ? [Number(maj) + 1, 0, 0] : [Number(maj), num(min) + 1, 0];
      return c >= 0 && cmp(v, upper) < 0;
    }
    return c === 0; // an exact version
  };
  return range.split("||").some((part) => part.trim().replace(/(>=|<=|>|<|\^|~)\s+/g, "$1").split(/\s+/).filter(Boolean).every(one));
}

test("every locked connector dependency admits Node 20", () => {
  const lock = JSON.parse(readFileSync(join(connectorDir, "package-lock.json"), "utf8"));
  const floors = [];
  for (const [name, entry] of Object.entries(lock.packages)) {
    if (entry.dev || !entry.engines?.node) continue;
    if (!allowsNode20(entry.engines.node)) floors.push(`${name || "(root)"}: ${entry.engines.node}`);
  }
  assert.deepEqual(floors, [], "these locked packages do not admit Node 20");
});


test("shared block ranges keep connector writes outside frontmatter and examples", async () => {
  const prefix = "---\nowner: Ada Example\nexample: |\n  ~~~new-tasks\n  - hidden\n  ~~~\n---\n````markdown\n```new-tasks\n- example\n```\n````\n";
  await writeFile(join(root, "Wiki/Notes/Inbox.md"), (prefix + "~~~new-tasks\n- real\n~~~~\n").replace(/\n/g, "\r\n"));
  assert.deepEqual((await run("my_inbox")).new_task_lines[0].items, ["real"]);
  await run("add_to_inbox", { lines: ["added"] });
  assert.equal(await read("Wiki/Notes/Inbox.md"), prefix + "~~~new-tasks\n- real\n- added\n~~~~\n");
  const taskPrefix = "---\nid: T-3\nstatus: To Do\n---\n````markdown\n```comments\nexample\n```\n````\n";
  await writeFile(join(root, "Wiki/Tasks/Free one.md"), taskPrefix + "~~~comments\nkept\n~~~~\n");
  await run("comment_on_task", { task: "T-3", comment: "Actual comment" });
  const posted = await read("Wiki/Tasks/Free one.md");
  assert.ok(posted.startsWith(taskPrefix + "~~~comments\nkept\n"));
  assert.match(posted, /    Actual comment\n~~~~\n$/);
});

test("only the allowed changes work; the others refuse and change nothing", async () => {
  const vault = openVault(folderStorage(root), env), names = (list, off) => list.filter((t) => t.write && !!t.off === off).map((t) => t.name);
  const all = ["add_to_inbox", "comment_on_task", "claim_task", "set_task_context", "set_task_status"];
  assert.deepEqual(names(createTools(vault), false), all, "without the setting it works as before");
  const some = createTools(vault, { write: allowedWrites("comment_on_task, add_to_inbox", tools) });
  assert.deepEqual([names(some, false), names(some, true)], [["add_to_inbox", "comment_on_task"], ["claim_task", "set_task_context", "set_task_status"]]);
  const before = await read("Wiki/Tasks/Free one.md"), use = (name, args) => some.find((t) => t.name === name).run(args);
  await assert.rejects(use("claim_task", { task: "T-3", agent: "Claude" }), /claim_task is turned off.*Nothing was changed/);
  assert.equal(await read("Wiki/Tasks/Free one.md"), before);
  await use("comment_on_task", { task: "T-3", comment: "Hello" });
  assert.match(await read("Wiki/Tasks/Free one.md"), /Hello/);
  const info = await use("vault_info");
  assert.deepEqual([info.may_change_with, info.turned_off], [["add_to_inbox", "comment_on_task"], ["claim_task", "set_task_context", "set_task_status"]]);
  const none = createTools(vault, { readOnly: true, write: ["claim_task"] });
  assert.deepEqual(names(none, true), all, "read only wins");
  const said = await accessSummary(vault, some);
  assert.match(said, /Acts for: Ada Example, @ada-example\nMay read: every Markdown note in Wiki, hidden folders left out\nMay change, with these tools:\n  add_to_inbox: .*\n  comment_on_task: .*\nTurned off:\n  claim_task: .*\n  set_task_context: .*\n  set_task_status: /);
  assert.match(await accessSummary(openVault(folderStorage(root), { COMMONPLACE_NAME: "Cy New" }), some), /No login: comments are refused\nTurned off/);
  assert.match(await accessSummary(vault, none), /May change: nothing\nTurned off:/);
});

test("the allowed changes are tool names; a wrong one stops instead of guessing", () => {
  assert.equal(allowedWrites("", tools), null);
  assert.deepEqual(allowedWrites("None", tools), []);
  assert.deepEqual(allowedWrites(" claim_task  claim_task,", tools), ["claim_task"]);
  for (const empty of [",", " , ,"]) assert.throws(() => allowedWrites(empty, tools), /names no changes/);
  for (const wrong of ["comments", "read_note", "none, claim_task", "none,none", "CLAIM_TASK", "--read-only"]) assert.throws(() => allowedWrites(wrong, tools), /isn't a tool that changes something\. Use: add_to_inbox/);
});

test("unclear settings stop the connector; they never mean everything is allowed", () => {
  const o = options(["--folder", "D:/My vault", "--write=comment_on_task,claim_task", "--check"], {});
  assert.deepEqual(o, { folder: "D:/My vault", github: "", branch: "main", readOnly: false, write: "comment_on_task,claim_task", check: true });
  for (const bad of [["--writes", "none"], ["--Write", "none"], ["-write", "none"], ["--readonly"], ["--read_only"], ["--write"], ["--write="], ["--write", "${x}"],
    ["--write", "--read-only"], ["--branch", "--write", "none"], ["--write", "none", "--write", "claim_task"], ["--write", "comment_on_task,", "add_to_inbox"],
    ["--read-only", "false"], ["--read-only="], ["--read-only=${x}"], ["--read-only=maybe"]]) assert.throws(() => options(bad, {}), Error, bad.join(" "));
  assert.throws(() => options([], { COMMONPLACE_READ_ONLY: "ja" }), /Use true or false/);
  for (const on of ["1", "true", "YES", "on"]) assert.equal(options([], { COMMONPLACE_READ_ONLY: on }).readOnly, true);
  for (const off of ["", "false", "0", "${user_config.read_only}"]) assert.equal(options([], { COMMONPLACE_READ_ONLY: off }).readOnly, false);
  assert.equal(options(["--read-only=false"], {}).readOnly, false);
  // A token in the wrong place stays out of the message.
  const token = "github_pat_" + "a1".repeat(12);
  for (const bad of [[token], [`--${token}`], [`-token=${token}`], [`--read-only=${token}`]]) assert.throws(() => options(bad, {}), (e) => !e.message.includes(token));
  assert.throws(() => allowedWrites(token, tools), (e) => !e.message.includes(token) && /isn't a tool/.test(e.message));
  assert.equal(options([], { COMMONPLACE_WRITE: "${a},claim_task,${b}" }).write, "${a},claim_task,${b}", "half filled isn't blank");
  // The argument wins over the environment; an app's blank or unfilled setting is not set.
  assert.equal(options(["--write", "none"], { COMMONPLACE_WRITE: "claim_task" }).write, "none");
  for (const blank of ["", " ", "${user_config.write}"]) assert.equal(options([], { COMMONPLACE_WRITE: blank }).write, "");
});
