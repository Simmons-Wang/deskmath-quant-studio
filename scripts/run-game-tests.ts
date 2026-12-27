import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

// Runs every *.test.ts under the given folders (default: src and scripts), so a new test file can't be missed.
const roots = process.argv.slice(2);
if (roots.length === 0) roots.push("src", "scripts");

const testFiles = roots
  .flatMap((root) =>
    fs
      .readdirSync(path.resolve(root), { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".test.ts"))
      .map((file) => path.resolve(root, file)),
  )
  .sort();

if (testFiles.length === 0) {
  console.error(`No *.test.ts files found under: ${roots.join(", ")}`);
  process.exit(1);
}

const tsxCli = path.resolve("node_modules/tsx/dist/cli.mjs");
const result = spawnSync(process.execPath, [tsxCli, "--test", ...testFiles], {
  stdio: "inherit",
});

process.exit(result.status ?? 1);
