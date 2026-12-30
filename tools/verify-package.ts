// Checks the package `nx build` wrote before anyone packs it: it ships no dependencies of any kind (Prettier is its only
// peer), and every file the plugin loads at run time is there.
//
//   node tools/verify-package.ts <built package dir>
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2];
if (!dir) throw new Error("usage: node tools/verify-package.ts <built package dir>");

const manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8")) as Record<string, unknown>;
const problems: string[] = [];
for (const field of [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "bundleDependencies",
  "bundledDependencies",
]) {
  const value = manifest[field];
  if (value && (typeof value !== "object" || Object.keys(value).length > 0)) {
    problems.push(`package.json has "${field}"; the package ships none`);
  }
}
for (const file of [
  "src/index.js",
  "src/worker.js",
  "src/range.js",
  "src/index.d.ts",
  "src/parse.lua",
  "vendor/tl.lua",
  "vendor/tl.LICENSE",
  "README.md",
  "LICENSE",
]) {
  if (!existsSync(join(dir, file))) problems.push(`${file} is missing`);
}
if (problems.length) {
  console.error(problems.map((p) => `${dir}: ${p}`).join("\n"));
  process.exit(1);
}
console.log(`verify-package: ${dir} has no dependencies and every runtime file`);
