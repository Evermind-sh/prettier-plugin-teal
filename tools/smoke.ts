// Installs the packed package the way a user would and formats a file with it through the Prettier CLI. Catches a file
// missing from the tarball (parse.lua, tl.lua), a broken `exports` map or a bad peer import before npm does.
//
//   node tools/smoke.ts <assembled package dir>
//
// The package is packed with `npm pack`, unpacked into a scratch project's node_modules beside a link to this
// workspace's Prettier, and the config names it as users do: "plugins": ["<package name>"].
import { strict as assert } from "node:assert";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const dir = process.argv[2];
if (!dir) throw new Error("usage: node tools/smoke.ts <assembled package dir>");

// The name users install and list under "plugins", scope included.
const name = (JSON.parse(readFileSync(join(resolve(dir), "package.json"), "utf8")) as { name: string }).name;

const project = mkdtempSync(join(tmpdir(), "teal-smoke-"));
try {
  const tarball = execFileSync("npm", ["pack", resolve(dir), "--pack-destination", project, "--silent"], {
    encoding: "utf8",
  }).trim();
  const installed = join(project, "node_modules", ...name.split("/"));
  mkdirSync(installed, { recursive: true });
  execFileSync("tar", ["-xzf", join(project, tarball), "-C", installed, "--strip-components", "1"]);
  symlinkSync(resolve("node_modules", "prettier"), join(project, "node_modules", "prettier"), "dir");

  const config: Record<string, unknown> = { plugins: [name] };
  if (process.env["TEAL_LUA"]) config["tealLua"] = process.env["TEAL_LUA"];
  writeFileSync(join(project, ".prettierrc"), JSON.stringify(config));
  writeFileSync(join(project, "smoke.tl"), "local   t = {a=1,b={1,2}}\n");

  const prettier = resolve("node_modules", "prettier", "bin", "prettier.cjs");
  execFileSync(process.execPath, [prettier, "--write", "smoke.tl"], { cwd: project, stdio: "inherit" });
  assert.equal(readFileSync(join(project, "smoke.tl"), "utf8"), "local t = { a = 1, b = { 1, 2 } }\n");
  console.log(`smoke: ${tarball} installs and formats Teal`);
} finally {
  rmSync(project, { recursive: true, force: true });
}
