#!/usr/bin/env node
// The Commonplace.md connector: a local MCP server that AI apps (Claude, Codex and others) start on this
// computer and talk to over stdin and stdout. It works on one vault, a folder or a GitHub repo:
//
//   node server.mjs --folder "D:/Notes/My vault"
//   node server.mjs --github owner/repo [--branch main]     (token in COMMONPLACE_TOKEN or GITHUB_TOKEN)
//
// COMMONPLACE_NAME and COMMONPLACE_LOGIN say who you are when the vault can't tell. See docs/connector.md.

import { readFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { folderStorage, githubStorage } from "./storage.mjs";
import { createTools, openVault } from "./tools.mjs";

const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

/** `--name value` arguments, with the environment as the fallback (an app's settings often only have one). */
function options(argv, env) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const m = /^--([\w-]+)(?:=(.*))?$/.exec(argv[i]);
    if (!m) continue;
    // --read-only is a switch; the others take a value.
    out[m[1]] = m[2] ?? (m[1] === "read-only" ? "1" : argv[++i]);
  }
  // An app may pass a setting left empty as "" or as its own unfilled `${user_config.x}`: both mean not set.
  const get = (arg, name) => [out[arg], env[name]].map((v) => String(v ?? "").trim()).find((v) => v && !/^\$\{.*\}$/.test(v)) ?? "";
  return {
    folder: get("folder", "COMMONPLACE_FOLDER"),
    github: get("github", "COMMONPLACE_REPO"),
    branch: get("branch", "COMMONPLACE_BRANCH") || "main",
    readOnly: /^(1|true|yes)$/i.test(get("read-only", "COMMONPLACE_READ_ONLY")),
  };
}

/** The plain input schema of a tool, in the MCP library's zod form. */
function schema(input) {
  const shape = {};
  for (const [key, arg] of Object.entries(input)) {
    let t = arg.type === "string[]" ? z.array(z.string()) : arg.type === "number" ? z.number().int().positive()
      : arg.type === "boolean" ? z.boolean() : z.string();
    t = t.describe(arg.about);
    shape[key] = arg.optional ? t.optional() : t;
  }
  return shape;
}

async function main() {
  const env = process.env;
  const opt = options(process.argv.slice(2), env);
  if (!opt.folder === !opt.github) {
    console.error("Say which vault: --folder <path on this computer> or --github <owner/repo>. See docs/connector.md.");
    process.exit(2);
  }
  let storage;
  if (opt.folder) storage = folderStorage(opt.folder);
  else {
    const [owner, repo] = opt.github.split("/");
    if (!owner || !repo) { console.error("--github wants owner/repo."); process.exit(2); }
    storage = githubStorage({ owner, repo, branch: opt.branch, token: [env.COMMONPLACE_TOKEN, env.GITHUB_TOKEN].find((t) => t && !/^\$\{/.test(t)) });
  }
  const vault = openVault(storage, env);
  await vault.load();

  const server = new McpServer({ name: "commonplace-md", title: "Commonplace.md", version }, {
    instructions: "A Commonplace.md vault: Markdown notes and tasks. Call vault_info first. Tasks are notes with properties "
      + "(id, status, assignee, ...); find them with list_tasks or my_inbox, read them whole with read_task. Follow the vault's own "
      + "rules (often in AGENTS.md or a How We Work note): claim a task before working on it. If identity is unknown, conflicting or ambiguous, ask the person to correct the connector configuration. Never guess their identity. A different agent of the same person also owns a separate claim: ask for a handoff and have the existing claim released first. anyway only overrides asset conflicts. For set_task_status on an agent claim, provide your own agent name.",
  });
  for (const tool of createTools(vault)) {
    if (tool.write && opt.readOnly) continue;
    server.registerTool(tool.name, {
      title: tool.title, description: tool.description, inputSchema: schema(tool.input),
      annotations: { readOnlyHint: !tool.write, destructiveHint: false, openWorldHint: false },
    }, async (args) => {
      try {
        const result = await tool.run(args ?? {});
        return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
      } catch (e) {
        return { isError: true, content: [{ type: "text", text: e?.message || String(e) }] };
      }
    });
  }
  await server.connect(new StdioServerTransport());
  console.error(`Commonplace.md connector ${version}: ${storage.where}${opt.readOnly ? " (read only)" : ""}`);
}

main().catch((e) => {
  console.error(e?.message || e);
  process.exit(1);
});
