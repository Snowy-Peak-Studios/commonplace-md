import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";

// The example vault's agent skills: one real copy in .agents/skills/, a pointer in .claude/skills/,
// and a line for each in AGENTS.md and the linked agent guide.
const vault = new URL("../example-vault/", import.meta.url);
const read = (path) => readFileSync(new URL(path, vault), "utf8");
const skills = readdirSync(new URL(".agents/skills/", vault));

const frontMatter = (text) => {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
  assert.ok(m, "the file starts with front matter");
  return Object.fromEntries(m[1].split("\n").map((line) => {
    const i = line.indexOf(":");
    return [line.slice(0, i).trim(), line.slice(i + 1).trim()];
  }));
};

test("the example vault has skills", () => {
  assert.ok(skills.length >= 4, `found ${skills.join(", ")}`);
});

test("every skill has its folder's name and a description", () => {
  for (const name of skills) {
    const fm = frontMatter(read(`.agents/skills/${name}/SKILL.md`));
    assert.equal(fm.name, name);
    assert.ok(fm.description.length > 40, `${name} has a description`);
  }
});

test("every skill has a Claude Code pointer with the same name and description, and nothing else does", () => {
  for (const name of skills) {
    const real = frontMatter(read(`.agents/skills/${name}/SKILL.md`));
    const text = read(`.claude/skills/${name}/SKILL.md`);
    assert.deepEqual(frontMatter(text), real, `${name}: the pointer's front matter matches`);
    assert.ok(text.includes(`.agents/skills/${name}/SKILL.md`), `${name}: the pointer points at the skill`);
  }
  for (const name of readdirSync(new URL(".claude/skills/", vault))) {
    assert.ok(existsSync(new URL(`.agents/skills/${name}/SKILL.md`, vault)), `${name}: a pointer with no skill`);
  }
});

test("AGENTS.md and the agent guide list every skill, reachable from README", () => {
  const agents = read("AGENTS.md");
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const guide = readFileSync(new URL("../docs/ai-agents.md", import.meta.url), "utf8");
  assert.ok(readme.includes("(docs/ai-agents.md)"), "the README links the agent guide");
  for (const name of skills) {
    assert.ok(agents.includes(`\`${name}\``), `AGENTS.md lists ${name}`);
    assert.ok(guide.includes(`(../example-vault/.agents/skills/${name}/SKILL.md)`), `the agent guide links ${name}`);
  }
});

test("skills and pointers are LF", () => {
  for (const name of skills) {
    for (const path of [`.agents/skills/${name}/SKILL.md`, `.claude/skills/${name}/SKILL.md`]) {
      const text = read(path);
      assert.ok(!text.includes("\r"), `${path} is LF`);
    }
  }
});

test("the first run asks quick or advanced first, and advanced asks at most six questions", () => {
  const agents = read("AGENTS.md");
  const run = /^## [^\n]*First run[^\n]*\n([\s\S]*?)(?=^## The vault is the hub$)/m.exec(agents)?.[1];
  assert.ok(run, "AGENTS.md has a First run section");
  assert.match(run.split("\n").find((line) => line.startsWith("> ")), /Quick or advanced/, "the first question");
  const asked = /^\*\*Advanced:\*\*[\s\S]*?(?=^\*\*Write the answers down)/m.exec(run)?.[0];
  const questions = asked.match(/^\d+\. \*\*.*\?\*\*/gm) || [];
  assert.equal(questions.length, 6);
  assert.equal(questions.length, (asked.match(/^\d+\. /gm) || []).length, "every numbered line is a question");
  for (const part of asked.split(/^(?=\d+\. )/m).slice(1)) assert.match(part, /default/, `a default for: ${part.split("\n")[0]}`);
  for (const name of run.match(/`([a-z]+-[a-z]+(?:-[a-z]+)*)`/g).map((n) => n.slice(1, -1))) assert.ok(skills.includes(name), `${name} is a skill`);
  // The parts a choice turns off are named by their headings, so they must still be there.
  for (const heading of ["Several agents at once", "Occupied assets", "Sibling vaults and routing"]) {
    assert.ok(run.includes(`*${heading}*`), `the first run names ${heading}`);
    assert.match(agents, new RegExp(`^#+ ${heading}$`, "m"), `${heading} is a part of AGENTS.md`);
  }
  const prompt = readFileSync(new URL("../docs/getting-started.md", import.meta.url), "utf8").match(/```text\nSet up Commonplace\.md[\s\S]*?\n```/)[0];
  assert.ok(prompt.indexOf("quick or advanced set-up?") < prompt.indexOf("\n1. "), "the setup prompt asks it before its first step");
});
