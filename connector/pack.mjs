// Builds connector/dist/commonplace-md.mcpb, the one-click install for the Claude desktop app:
//   cd connector && npm install && npm run pack
// The bundle keeps the repo's layout (connector/, src/, vendor/), so the server finds the app's code where it
// always does. It holds only what the server needs, and the packages without their dev tools.

import { execSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..");
const out = join(here, "dist");
const stage = join(out, "bundle");

rmSync(out, { recursive: true, force: true });
mkdirSync(join(stage, "connector"), { recursive: true });
for (const f of ["server.mjs", "tools.mjs", "storage.mjs", "package.json", "package-lock.json"]) cpSync(join(here, f), join(stage, "connector", f));
for (const f of ["src/vault.js", "src/bases.js", "src/task-pause.js", "src/github.js", "vendor/vendor.js", "vendor/LICENSES.md", "LICENSE"])
  cpSync(join(repo, f), join(stage, f), { recursive: true });
cpSync(join(repo, "icons/icon-512.png"), join(stage, "icon.png"));

// The manifest's version follows the connector's package.json.
const { version } = JSON.parse(readFileSync(join(here, "package.json"), "utf8"));
const manifest = JSON.parse(readFileSync(join(here, "manifest.json"), "utf8"));
writeFileSync(join(stage, "manifest.json"), JSON.stringify({ ...manifest, version }, null, 2) + "\n");

const q = JSON.stringify; // paths may have spaces
execSync("npm ci --omit=dev --no-audit --no-fund", { cwd: join(stage, "connector"), stdio: "inherit" });
execSync(`npx -y @anthropic-ai/mcpb@2 pack ${q(stage)} ${q(join(out, "commonplace-md.mcpb"))}`, { stdio: "inherit" });
console.log(`Built ${join(out, "commonplace-md.mcpb")}`);
