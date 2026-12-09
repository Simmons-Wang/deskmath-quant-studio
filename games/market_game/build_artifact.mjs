// Bundles the multi-file market_game project into a single self-contained
// HTML file suitable for publishing as a Claude Artifact (no external
// stylesheet links, no ES module imports across files — everything inlined).
//
// This is a dumb bundler on purpose: it strips `import {...} from "..."` and
// `export` keywords via regex and concatenates files in dependency order. It
// is NOT a general-purpose bundler — it only works because this project's
// modules are simple (no default exports, no re-exports, no naming
// collisions across files). Re-run after editing any source file:
//
//   node build_artifact.mjs
//
// Output: artifact.html (gitignored-style scratch output, not the source of
// truth — engine/, games/, ui/, styles/, index.html remain canonical).

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = dirname(fileURLToPath(import.meta.url));

const JS_FILES_IN_ORDER = [
  "engine/shuffle.js",
  "engine/randomizer.js",
  "engine/roundEngine.js",
  "engine/scoring.js",
  "games/cards.js",
  "games/coin.js",
  "games/dice.js",
  "ui/dom.js",
  "ui/timer.js",
  "ui/cardRenderer.js",
  "ui/coinRenderer.js",
  "ui/diceRenderer.js",
  "ui/gameCatalog.js",
  "ui/render.js",
];

const CSS_FILES_IN_ORDER = ["styles/tokens.css", "styles/layout.css", "styles/components.css"];

function stripModuleSyntax(src, filename) {
  return src
    // import { a, b } from "./x.js";  /  import { a } from "../y.js";
    .replace(/^import\s*\{[^}]*\}\s*from\s*["'][^"']+["'];?\s*$/gm, "")
    // export function foo(...)  ->  function foo(...)
    .replace(/^export\s+function\b/gm, "function")
    // export const FOO = ...  ->  const FOO = ...
    .replace(/^export\s+const\b/gm, "const")
    // trailing "export function initApp" style already handled above; guard
    // against any remaining bare "export " that would be invalid outside modules
    .replace(/^export\s+/gm, "");
}

function readAll(files) {
  return files.map((f) => {
    const full = join(ROOT, f);
    const raw = readFileSync(full, "utf8");
    return `// ---- ${f} ----\n` + stripModuleSyntax(raw, f);
  });
}

const jsBundle = readAll(JS_FILES_IN_ORDER).join("\n\n");
const cssBundle = CSS_FILES_IN_ORDER.map((f) => readFileSync(join(ROOT, f), "utf8")).join("\n\n");

const indexHtml = readFileSync(join(ROOT, "index.html"), "utf8");

// Pull the <body>...</body> inner markup (everything between the opening
// <body> tag and the module <script> at the end) out of index.html so the
// bundle stays in sync with the real markup instead of duplicating it by hand.
const bodyMatch = indexHtml.match(/<body>([\s\S]*?)<script type="module">/);
if (!bodyMatch) throw new Error("Could not locate body markup in index.html");
const bodyMarkup = bodyMatch[1].replace(/<\/div>\s*$/, "</div>"); // no-op, keeps intent explicit

const titleMatch = indexHtml.match(/<title>([\s\S]*?)<\/title>/);
const title = titleMatch ? titleMatch[1] : "Two-Way Market";

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title}</title>
<style>
${cssBundle}
</style>
</head>
<body>
${bodyMarkup}

<script>
(function () {
  "use strict";

${jsBundle}

  initApp();
})();
</script>
</body>
</html>
`;

writeFileSync(join(ROOT, "artifact.html"), html);
console.log(`Wrote artifact.html (${(html.length / 1024).toFixed(1)} KB)`);
