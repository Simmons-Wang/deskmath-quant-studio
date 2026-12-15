import fs from "node:fs";
import path from "node:path";

function emit(payload) {
  process.stdout.write(JSON.stringify(payload));
}

let input = null;
try {
  const raw = fs.readFileSync(0, "utf8");
  input = raw ? JSON.parse(raw) : null;
} catch {
  emit({});
  process.exit(0);
}

const toolName = input?.toolCall?.name ?? "";
const args = input?.toolCall?.args ?? {};

if (toolName === "edit_file" || toolName === "write_file") {
  const target = String(args.Path ?? args.TargetFile ?? "");
  const base = path.basename(target).toLowerCase();

  const isProtectedEnv =
    (base === ".env" || base.startsWith(".env.")) && base !== ".env.example";
  const isProtectedFile =
    isProtectedEnv ||
    base === "package-lock.json" ||
    base === "tsconfig.tsbuildinfo" ||
    base === "credentials.json";

  if (isProtectedFile) {
    emit({
      decision: "deny",
      reason: `Direct edits to ${path.basename(target)} are blocked by workspace policy.`,
    });
    process.exit(0);
  }
}

if (toolName === "run_command") {
  const cmd = String(args.CommandLine ?? "");
  const riskyPatterns = [
    /deploy-gcp\.sh/i,
    /cloudrun-button-precreate\.sh/i,
    /\bgcloud\s+(alpha\s+|beta\s+)?run\s+deploy\b/i,
    /\bgcloud\s+builds\s+submit\b/i,
    /\bgcloud\s+firestore\s+databases\s+delete\b/i,
    /\bgit\s+push\b.*(--force|\s-f(\s|$))/i,
  ];

  if (riskyPatterns.some((pattern) => pattern.test(cmd))) {
    emit({
      decision: "force_ask",
      reason:
        "Production deploy or destructive command requires explicit confirmation.",
    });
    process.exit(0);
  }
}

emit({});
process.exit(0);
