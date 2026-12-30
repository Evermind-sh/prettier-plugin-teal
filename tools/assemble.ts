// Assembles the package npm receives: the compiled lib/ (already written by tsc), parse.lua beside it, the vendored
// tl.lua and its licence, the manifest, the README and the licence. Run by `nx build`:
//
//   node tools/assemble.ts <package dir> <output dir>
//
// Fails if the manifest gains dependencies of any kind: the package promises to have none but its Prettier peer, and the
// workspace's tools belong in the root package.json.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [pkgDir, outDir] = process.argv.slice(2);
if (!pkgDir || !outDir) throw new Error("usage: node tools/assemble.ts <package dir> <output dir>");

const manifest = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8")) as Record<string, unknown>;
for (const field of [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "bundleDependencies",
  "bundledDependencies",
]) {
  if (field in manifest) throw new Error(`${pkgDir}/package.json: "${field}" is not allowed; the package ships none`);
}
// Fields that mean nothing to someone installing the package.
for (const field of ["scripts", "nx"]) delete manifest[field];

mkdirSync(join(outDir, "lib"), { recursive: true });
mkdirSync(join(outDir, "vendor"), { recursive: true });
writeFileSync(join(outDir, "package.json"), JSON.stringify(manifest, null, 2) + "\n");
copyFileSync(join(pkgDir, "src", "parse.lua"), join(outDir, "lib", "parse.lua"));
copyFileSync(join(pkgDir, "vendor", "tl.lua"), join(outDir, "vendor", "tl.lua"));
copyFileSync(join(pkgDir, "vendor", "tl.LICENSE"), join(outDir, "vendor", "tl.LICENSE"));
copyFileSync("README.md", join(outDir, "README.md"));
copyFileSync("LICENSE", join(outDir, "LICENSE"));
console.log(`assembled ${outDir}`);
