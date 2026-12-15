import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

function emit(payload) {
  process.stdout.write(JSON.stringify(payload));
}

function isInsideDir(filePath, dirPath) {
  const rel = path.relative(dirPath, filePath);
  return Boolean(rel) && !rel.startsWith("..") && !path.isAbsolute(rel);
}

let input = null;
try {
  const raw = fs.readFileSync(0, "utf8");
  input = raw ? JSON.parse(raw) : null;
} catch {
  emit({});
  process.exit(0);
}

if (input?.error) {
  emit({});
  process.exit(0);
}

const target = String(
  input?.toolCall?.args?.Path ?? input?.toolCall?.args?.TargetFile ?? "",
);
if (!target) {
  emit({});
  process.exit(0);
}

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const workspaceDir = path.resolve(input?.cwd || path.resolve(scriptDir, "..", ".."));
const absTarget = path.isAbsolute(target)
  ? path.resolve(target)
  : path.resolve(workspaceDir, target);

if (!fs.existsSync(absTarget)) {
  emit({});
  process.exit(0);
}

const normTarget = process.platform === "win32" ? absTarget.toLowerCase() : absTarget;
const normSrc =
  process.platform === "win32"
    ? path.join(workspaceDir, "src").toLowerCase()
    : path.join(workspaceDir, "src");
const normScripts =
  process.platform === "win32"
    ? path.join(workspaceDir, "scripts").toLowerCase()
    : path.join(workspaceDir, "scripts");

if (!isInsideDir(normTarget, normSrc) && !isInsideDir(normTarget, normScripts)) {
  emit({});
  process.exit(0);
}

const ext = path.extname(absTarget).toLowerCase();
const lintableExts = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs"]);
if (!lintableExts.has(ext)) {
  emit({});
  process.exit(0);
}

const eslintBin = path.join(workspaceDir, "node_modules", "eslint", "bin", "eslint.js");
if (!fs.existsSync(eslintBin)) {
  emit({});
  process.exit(0);
}

const result = spawnSync(
  process.execPath,
  [eslintBin, "--no-warn-ignored", absTarget],
  {
    cwd: workspaceDir,
    encoding: "utf8",
    timeout: 12000,
  },
);

if (result.error || result.status === 0) {
  emit({});
  process.exit(0);
}

const relPath = path.relative(workspaceDir, absTarget) || path.basename(absTarget);
const output = `${result.stdout ?? ""}\n${result.stderr ?? ""}`.trim().slice(0, 2000);

emit({
  overwriteResult: `File saved, but ESLint reported issues in ${relPath}:\n${output}`,
});
process.exit(0);
