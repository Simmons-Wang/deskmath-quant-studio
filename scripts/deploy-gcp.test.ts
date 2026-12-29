import { after, test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Runs the real script with a fake gcloud and curl that only record their arguments.
// On Windows a plain "bash" is WSL, so only Git Bash will do.
const BASH = ["C:/Program Files/Git/bin/bash.exe", "/bin/bash"].find(
  (file) => file.startsWith("/") === (process.platform !== "win32") && fs.existsSync(file),
);
const skip = BASH ? false : "needs bash (Git Bash on Windows)";

const FAKE_GCLOUD = `#!/bin/bash
{ printf 'gcloud\\037'; printf '%s\\037' "$@"; printf '\\036'; } >> "$CALL_LOG"
case "$*" in
  *--data-file=-*) cat >/dev/null ;;
  "billing projects describe"*) echo True ;;
  "secrets versions access"*) [[ "$FAKE_SECRET_EXISTS" == "yes" ]] ;;
  "run services describe"*) echo "https://deskmath.example.test" ;;
  *set-cleanup-policies*)
    for arg in "$@"; do
      if [[ "$arg" == --policy=* ]]; then cat "\${arg#--policy=}" > "$CALL_LOG.policy"; fi
    done
    exit "\${FAKE_POLICY_STATUS:-0}" ;;
esac
`;
const FAKE_CURL = `#!/bin/bash
{ printf 'curl\\037'; printf '%s\\037' "$@"; printf '\\036'; } >> "$CALL_LOG"
exit "\${FAKE_CURL_STATUS:-0}"
`;
// PATH holds nothing but the fakes and these tools, so a real gcloud cannot be found.
const REAL_TOOLS = ["cat", "date", "mktemp", "rm", "sed", "sleep", "tr"];
const LAUNCHER = `
PATH="$(cd "$1" && pwd)"
export PATH
for name in gcloud curl; do
  if [[ "$(type -P "$name")" != "$PATH/$name" ]]; then
    echo "refusing to run: $name is not the fake" >&2
    exit 97
  fi
done
exec "$BASH" "$2"
`;

const root = fs.mkdtempSync(path.join(os.tmpdir(), "deskmath-deploy-"));
after(() => fs.rmSync(root, { recursive: true, force: true }));

const bin = path.join(root, "bin");
const script = path.join(root, "deploy-gcp.sh");
fs.mkdirSync(bin);
fs.writeFileSync(path.join(bin, "gcloud"), FAKE_GCLOUD, { mode: 0o755 });
fs.writeFileSync(path.join(bin, "curl"), FAKE_CURL, { mode: 0o755 });
for (const tool of REAL_TOOLS) {
  const body = `#!/bin/bash\nPATH=/usr/bin:/bin exec ${tool} "$@"\n`;
  fs.writeFileSync(path.join(bin, tool), body, { mode: 0o755 });
}
fs.writeFileSync(
  script,
  fs.readFileSync(path.resolve("scripts/deploy-gcp.sh"), "utf8").replaceAll("\r", ""),
);

const LOCK = {
  AUTH_REQUIRED: "true",
  ALLOWED_EMAILS: "you@example.com,partner+desk@example.co.uk",
  NEXT_PUBLIC_FIREBASE_API_KEY: "AIzaSy-placeholder_Key",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "demo-project.firebaseapp.com",
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-project",
  NEXT_PUBLIC_FIREBASE_APP_ID: "1:1234567890:web:abc123",
};

function deploy(settings: Record<string, string>) {
  const log = path.join(root, "calls.log");
  fs.writeFileSync(log, "");
  const result = spawnSync(BASH ?? "", ["-c", LAUNCHER, "launcher", bin, script], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    // A clean environment: nothing from the developer's shell reaches the script.
    env: {
      NODE_ENV: "test",
      SystemRoot: process.env.SystemRoot,
      HOME: root,
      TMPDIR: root,
      CALL_LOG: log,
      PROJECT_ID: "demo-project",
      ...settings,
    },
  });
  const calls = fs
    .readFileSync(log, "utf8")
    .split("\x1e")
    .filter(Boolean)
    .map((call) => call.split("\x1f").slice(0, -1));
  return { status: result.status, output: result.stdout + result.stderr, calls };
}

function deployFlags(run: ReturnType<typeof deploy>): string[] {
  assert.equal(run.status, 0, run.output);
  const deploys = run.calls.filter((call) => call[1] === "run" && call[2] === "deploy");
  assert.equal(deploys.length, 1);
  return deploys[0].slice(3);
}

/** Splits a flag value the way "gcloud topic escaping" documents: ^DELIM^key=value... */
function envVars(flags: string[]): Record<string, string> {
  const prefix = "--update-env-vars=";
  const flag = flags.find((item) => item.startsWith(prefix));
  assert.ok(flag, `no ${prefix} in: ${flags.join(" ")}`);
  const [, delimiter = ",", list] = /^(?:\^([^^]+)\^)?([\s\S]*)$/.exec(flag.slice(prefix.length)) ?? [];
  return Object.fromEntries(
    list.split(delimiter).map((item) => {
      const split = item.indexOf("=");
      assert.ok(split > 0, `Bad syntax for dict arg: [${item}]`);
      return [item.slice(0, split), item.slice(split + 1)];
    }),
  );
}

test("a locked deploy passes every sign-in setting through intact", { skip }, () => {
  const run = deploy(LOCK);
  const vars = envVars(deployFlags(run));
  for (const [name, value] of Object.entries(LOCK)) assert.equal(vars[name], value, name);
  assert.equal(vars.STORAGE_BACKEND, "gcp");
  assert.equal(vars.GOOGLE_CLOUD_PROJECT, "demo-project");
  assert.doesNotMatch(run.output, /anyone with the URL/i);
});

test("a redeploy without sign-in settings leaves the service's own in place", { skip }, () => {
  const run = deploy({});
  const flags = deployFlags(run);
  const vars = envVars(flags);
  for (const name of Object.keys(LOCK)) assert.equal(name in vars, false, name);
  assert.equal(flags.some((flag) => /^--(set|clear)-env-vars|^--env-vars-file/.test(flag)), false);
  assert.match(run.output, /already locked stays locked/);
  assert.match(run.output, /anyone with the URL can read, change and delete/i);
});

test("settings that arrive empty count as not supplied", { skip }, () => {
  const blank = Object.fromEntries(Object.keys(LOCK).map((name) => [name, ""]));
  const vars = envVars(deployFlags(deploy(blank)));
  for (const name of Object.keys(LOCK)) assert.equal(name in vars, false, name);
});

test("AUTH_REQUIRED=false unlocks on purpose and warns", { skip }, () => {
  const run = deploy({ AUTH_REQUIRED: "false" });
  assert.equal(envVars(deployFlags(run)).AUTH_REQUIRED, "false");
  assert.match(run.output, /anyone with the URL can read, change and delete/i);
  assert.doesNotMatch(run.output, /stays locked/);
});

test("an incomplete lock stops before any command runs", { skip }, () => {
  const required = [
    "ALLOWED_EMAILS",
    "NEXT_PUBLIC_FIREBASE_API_KEY",
    "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
  ];
  const none = deploy({ AUTH_REQUIRED: "true", ALLOWED_EMAILS: " , " });
  assert.equal(none.status, 1);
  assert.deepEqual(none.calls, []);
  for (const name of required) assert.match(none.output, new RegExp(name));

  const one = deploy({ ...LOCK, NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "" });
  assert.equal(one.status, 1);
  assert.deepEqual(one.calls, []);
  assert.match(one.output, /NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN/);
  assert.doesNotMatch(one.output, /ALLOWED_EMAILS|NEXT_PUBLIC_FIREBASE_API_KEY/);
});

test("values the app or gcloud would misread stop before any command runs", { skip }, () => {
  // Earlier versions of the app only lock on exactly "true".
  const typo = deploy({ ...LOCK, AUTH_REQUIRED: "True" });
  assert.equal(typo.status, 1);
  assert.deepEqual(typo.calls, []);
  assert.match(typo.output, /AUTH_REQUIRED must be/);

  const semicolons = deploy({ ...LOCK, ALLOWED_EMAILS: "you@example.com;partner@example.com" });
  assert.equal(semicolons.status, 1);
  assert.deepEqual(semicolons.calls, []);
  assert.match(semicolons.output, /commas/);

  // The app splits on commas only, so these would lock everyone out, the owner included.
  for (const gap of [" ", "\n"]) {
    const run = deploy({ ...LOCK, ALLOWED_EMAILS: `you@example.com${gap}partner@example.com` });
    assert.equal(run.status, 1);
    assert.deepEqual(run.calls, []);
    assert.match(run.output, /commas/);
  }
  const spaced = deploy({ ...LOCK, ALLOWED_EMAILS: " you@example.com , partner@example.com " });
  assert.equal(spaced.status, 0, spaced.output);
});

test("a failing health check fails the deploy", { skip }, () => {
  const run = deploy({ FAKE_CURL_STATUS: "22" });
  assert.notEqual(run.status, 0);
  assert.doesNotMatch(run.output, /is live/);
  assert.match(run.output, /health check/i);
});

test("the Gemini key secret replaces a plain GEMINI_API_KEY setting", { skip }, () => {
  // Cloud Run refuses to turn a plain setting into a secret, and the one-click button makes a plain one.
  const withSecret = deployFlags(deploy({ FAKE_SECRET_EXISTS: "yes" }));
  assert.ok(withSecret.includes("--set-secrets=GEMINI_API_KEY=deskmath-gemini-api-key:latest"));
  assert.ok(withSecret.includes("--remove-env-vars=GEMINI_API_KEY"));

  const withoutSecret = deployFlags(deploy({}));
  assert.equal(withoutSecret.some((flag) => flag.includes("GEMINI_API_KEY")), false);
});

test("the app gets access to its own bucket and key, not to every one in the project", { skip }, () => {
  const run = deploy({});
  assert.equal(run.status, 0, run.output);
  const grants = run.calls
    .filter((args) => args.includes("add-iam-policy-binding"))
    .map((args) => {
      const after = args.slice(1, args.indexOf("add-iam-policy-binding"));
      const target = args[args.indexOf("add-iam-policy-binding") + 1];
      assert.ok(args.includes("--member=serviceAccount:deskmath-runner@demo-project.iam.gserviceaccount.com"));
      return [...after, target, args.find((arg) => arg.startsWith("--role="))?.slice(7)].join(" ");
    });
  assert.deepEqual(grants, [
    "projects demo-project roles/datastore.user",
    "storage buckets gs://demo-project-deskmath-media roles/storage.objectAdmin",
    "secrets deskmath-gemini-api-key roles/secretmanager.secretAccessor",
  ]);
});

test("old images of this service are deleted, except the latest two", { skip }, () => {
  const run = deploy({ SERVICE_NAME: "my-math" });
  assert.equal(run.status, 0, run.output);
  const call = run.calls.find((args) => args.includes("set-cleanup-policies"));
  assert.ok(call?.includes("deskmath-repo") && call.includes("--no-dry-run"));
  // A Keep policy deletes nothing by itself. The names leave other apps in the repository alone.
  const only = { packageNamePrefixes: ["my-math"] };
  const policies = JSON.parse(fs.readFileSync(path.join(root, "calls.log.policy"), "utf8"));
  assert.deepEqual(policies, [
    { name: "delete-old", action: { type: "Delete" }, condition: { tagState: "any", ...only } },
    { name: "keep-latest-2", action: { type: "Keep" }, mostRecentVersions: { ...only, keepCount: 2 } },
  ]);
});

test("a cleanup policy that can't be set is reported, and the deploy goes on", { skip }, () => {
  const run = deploy({ FAKE_POLICY_STATUS: "1" });
  assert.ok(deployFlags(run).length > 0);
  assert.match(run.output, /WARNING: .*old images/i);
});

test("the GitHub deploy waits for the checks and passes settings through as they are", () => {
  const workflow = fs
    .readFileSync(path.resolve(".github/workflows/deploy-gcp.yml"), "utf8")
    .replaceAll("\r", "");
  assert.match(workflow, /^  checks:\n    uses: \.\/\.github\/workflows\/ci\.yml$/m);
  assert.match(workflow, /^  deploy:\n    needs: checks$/m);
  // A default such as "|| 'false'" would unlock a locked service on every push.
  for (const name of [...Object.keys(LOCK), "REGION", "SERVICE_NAME"]) {
    assert.ok(workflow.includes(`          ${name}: \${{ vars.${name} }}\n`), name);
  }
});

test("the deploy key that GitHub writes into the checkout is never uploaded", () => {
  for (const file of [".gitignore", ".dockerignore"]) {
    const lines = fs.readFileSync(path.resolve(file), "utf8").split(/\r?\n/);
    assert.ok(lines.includes("gha-creds-*.json"), file);
  }
});

test("a Cloud Build deploy leaves the service's sign-in settings in place", () => {
  const config = fs.readFileSync(path.resolve("cloudbuild.yaml"), "utf8");
  const flags = [...config.matchAll(/"(--[\w-]*env-vars=[^"]*)"/g)].map((match) => match[1]);
  assert.equal(flags.length, 1);
  const vars = envVars(flags);
  for (const name of Object.keys(LOCK)) assert.equal(name in vars, false, name);
  assert.equal(vars.GOOGLE_CLOUD_PROJECT, "$PROJECT_ID");
});
