// Run from the repository root. The register covers files in public/ and
// literal Unreal content roots. Listing an item does not clear it for release.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function files(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter(entry => entry.isFile())
    .map(entry => join(entry.parentPath, entry.name).replaceAll("\\", "/"))
    .sort();
}

const publicFiles = files("public");
const packs = new Set();
for (const path of files("unreal/Source")) {
  if (!/\.(cpp|h|inl)$/.test(path)) continue;
  const source = readFileSync(path, "utf8");
  for (const match of source.matchAll(/"\/Game\/((?:Fab\/)?[\w-]+)\//g)) {
    packs.add("/Game/" + match[1]);
  }
}
const entries = [...publicFiles, ...[...packs].sort(), "server/protee-link/ProTeeConnector.dll"];
const register = JSON.parse(readFileSync("docs/asset-register.json", "utf8"));
const known = new Set();
let pending = 0;
for (const group of register) {
  if (!group.source || !group.licence || !group.evidence) pending += group.items.length;
  for (const item of group.items) {
    if (known.has(item)) throw new Error("Duplicate asset: " + item);
    known.add(item);
  }
}
const missing = entries.filter(item => !known.has(item));
const current = new Set(entries);
const stale = [...known].filter(item => !current.has(item));
console.log(publicFiles.length, "public files,", packs.size, "Unreal roots, 1 connector,", pending, "entries awaiting evidence");
for (const item of missing) console.error("Unlisted:", item);
for (const item of stale) console.error("Stale:", item);
if (missing.length || stale.length || (pending && process.argv.includes("--release"))) process.exitCode = 1;
