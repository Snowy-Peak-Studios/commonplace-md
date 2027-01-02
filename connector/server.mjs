#!/usr/bin/env node
// The Commonplace.md connector: a local MCP server that AI apps (Claude, Codex and others) start on this
// computer and talk to over stdin and stdout. It works on one vault, a folder or a GitHub repo:
//
//   node server.mjs --folder "D:/Notes/My vault"
//   node server.mjs --github owner/repo [--branch main]     (token in COMMONPLACE_TOKEN or GITHUB_TOKEN)
//
//   --write comment_on_task,add_to_inbox   only these changes (or --read-only)
//   --check                                show what an agent may read and change, then stop
//
// COMMONPLACE_NAME and COMMONPLACE_LOGIN say who you are when the vault can't tell. See docs/connector.md.

import { readFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { options, unfilled } from "./options.mjs";
import { folderStorage, githubStorage } from "./storage.mjs";
import { accessSummary, allowedWrites, createTools, openVault } from "./tools.mjs";

const { version } = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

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
  const env = Object.fromEntries(Object.entries(process.env).filter(([, value]) => !unfilled(value)));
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
    storage = githubStorage({ owner, repo, branch: opt.branch, token: [env.COMMONPLACE_TOKEN, env.GITHUB_TOKEN].find((t) => t) });
  }
  const vault = openVault(storage, env);
  await vault.load();
  const tools = createTools(vault, { readOnly: opt.readOnly, write: allowedWrites(opt.write, createTools(vault)) });
  if (opt.check) return console.log(await accessSummary(vault, tools));
  const off = new Map(tools.filter((t) => t.off).map((t) => [t.name, t]));

  const server = new McpServer({ name: "commonplace-md", title: "Commonplace.md", version }, {
    instructions: "A Commonplace.md vault: Markdown notes and tasks. Call vault_info first. Tasks are notes with properties "
      + "(id, status, assignee, ...); find them with list_tasks or my_inbox, read them whole with read_task. Follow the vault's own "
      + "rules (often in AGENTS.md or a How We Work note): claim a task before working on it. If identity is unknown, conflicting or ambiguous, ask the person to correct the connector configuration. Never guess their identity. A different agent of the same person also owns a separate claim: ask for a handoff and have the existing claim released first. anyway only overrides asset conflicts. For set_task_status and set_task_context on an agent claim, provide your own agent name.",
  });
  for (const tool of tools) {
    if (tool.off) continue;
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
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // A tool that's off isn't offered. An agent that calls it anyway is told why, not only that it doesn't exist.
  const handle = transport.onmessage;
  transport.onmessage = (message, extra) => {
    const tool = message?.method === "tools/call" && message.id !== undefined ? off.get(message.params?.name) : null;
    if (!tool) return handle(message, extra);
    tool.run().catch((e) => transport.send({ jsonrpc: "2.0", id: message.id, result: { isError: true, content: [{ type: "text", text: e.message }] } })).catch((e) => console.error(e?.message || e));
  };
  console.error(`Commonplace.md connector ${version}: ${storage.where}${opt.readOnly ? " (read only)" : off.size ? ` (turned off: ${[...off.keys()].join(", ")})` : ""}`);
}

main().catch((e) => {
  console.error(e?.message || e);
  process.exit(1);
});
