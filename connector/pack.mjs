// Builds connector/dist/commonplace-md.mcpb, the one-click install for the Claude desktop app:
//   cd connector && npm install && npm run pack
// The bundle keeps the repo's layout (connector/, src/, vendor/), so the server finds the app's code where it
// always does. It holds only what the server needs, and the packages without their dev tools.
//
// The packer is a pinned devDependency (see package.json), so packing does not depend on what a registry
// answers that day, and after building, the bundle's server is started once with the same Node to prove it
// starts. Node 20 or newer is required, like running the connector itself.

import { execSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..");
const out = join(here, "dist");
const stage = join(out, "bundle");

/** Copies the bundle's files into `stage` and stamps the manifest with the connector's version. Exported for the tests. */
export function stageBundle(stageDir) {
  rmSync(stageDir, { recursive: true, force: true });
  mkdirSync(join(stageDir, "connector"), { recursive: true });
  for (const f of ["server.mjs", "options.mjs", "tools.mjs", "related.mjs", "storage.mjs", "package.json", "package-lock.json"]) cpSync(join(here, f), join(stageDir, "connector", f));
  for (const f of ["src/vault.js", "src/bases.js", "src/task-pause.js", "src/github.js", "vendor/vendor.js", "vendor/LICENSES.md", "LICENSE"])
    cpSync(join(repo, f), join(stageDir, f));
  cpSync(join(repo, "icons/icon-512.png"), join(stageDir, "icon.png"));

  // The manifest's version follows the connector's package.json.
  const { version } = JSON.parse(readFileSync(join(here, "package.json"), "utf8"));
  const manifest = JSON.parse(readFileSync(join(here, "manifest.json"), "utf8"));
  writeFileSync(join(stageDir, "manifest.json"), JSON.stringify({ ...manifest, version }, null, 2) + "\n");
  return version;
}

/** Starts the staged server once to prove the bundle starts on this Node: it prints its banner and exits on EOF. */
export function smokeStart(stageDir) {
  return spawnSync(process.execPath, [join(stageDir, "connector", "server.mjs"), "--folder", stageDir], {
    input: "",
    timeout: 60000,
    encoding: "utf8",
  });
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const major = Number(process.version.match(/^v(\d+)/)[1]);
  if (major < 20) {
    console.error(`Packing needs Node 20 or newer (this is ${process.version}); the connector itself supports nothing older either.`);
    process.exit(1);
  }
  const version = stageBundle(stage);
  const q = JSON.stringify; // paths may have spaces
  execSync("npm ci --omit=dev --no-audit --no-fund", { cwd: join(stage, "connector"), stdio: "inherit" });
  try {
    const started = smokeStart(stage);
    const output = `${started.stdout || ""}${started.stderr || ""}`;
    if (started.status !== 0 || !output.includes("Commonplace.md connector")) {
      console.error(`The packed connector does not start on this Node (${process.version}):`);
      console.error(output || started.error || `exit code ${started.status}`);
      process.exit(1);
    }
  } catch (err) {
    console.error(`The packed connector does not start on this Node (${process.version}):`);
    console.error(err.stderr || err.message);
    process.exit(1);
  }
  execSync(`npx --no-install mcpb pack ${q(stage)} ${q(join(out, "commonplace-md.mcpb"))}`, { cwd: here, stdio: "inherit" });
  console.log(`Built ${join(out, "commonplace-md.mcpb")} (connector ${version}); the bundle started on Node ${process.version}.`);
}
