import { build } from "esbuild";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const output = new URL("../../vendor/pdf-export.js", import.meta.url);
await build({ entryPoints: [fileURLToPath(new URL("./pdf-entry.js", import.meta.url))], bundle: true,
  format: "esm", minify: true, legalComments: "eof", target: "es2020", outfile: fileURLToPath(output) });
const source = await readFile(output, "utf8"), marker = source.lastIndexOf("/*! Bundled license information:");
if (marker < 0) throw Error("Missing bundled license footer.");
// Optional contact addresses are omitted; copyright names and all license terms remain.
const notices = source.slice(marker).replace(/<[^<>\r\n]+@[^<>\r\n]+>/g, "").split("\n").map(line => line.trimEnd()).join("\n");
await writeFile(output, source.slice(0, marker) + notices);
