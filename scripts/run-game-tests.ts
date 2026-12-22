import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const GAME_DIRS = [
  "src/lib/games/etfArbitrage",
  "src/lib/games/marketGame",
  "src/lib/games/tradingGame",
  "src/lib/games/pokerGame",
];

const testFiles: string[] = [];
for (const dir of GAME_DIRS) {
  const absDir = path.resolve(dir);
  const entries = fs
    .readdirSync(absDir)
    .filter((f) => f.endsWith(".test.ts"))
    .sort();
  for (const entry of entries) {
    testFiles.push(path.join(absDir, entry));
  }
}
testFiles.push(path.resolve("src/lib/probDrills.test.ts"));

const tsxCli = path.resolve("node_modules/tsx/dist/cli.mjs");
const result = spawnSync(process.execPath, [tsxCli, "--test", ...testFiles], {
  stdio: "inherit",
});

process.exit(result.status ?? 1);
