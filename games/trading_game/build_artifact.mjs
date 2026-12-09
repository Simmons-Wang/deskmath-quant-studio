// Bundles the multi-file trading_game project into a single self-contained
// HTML file suitable for publishing as a Claude Artifact. Same approach as
// the other Trader_Prep game projects: strip import/export syntax and
// concatenate in dependency order. Re-run after editing any source file:
//
//   node build_artifact.mjs

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = dirname(fileURLToPath(import.meta.url));

const JS_FILES_IN_ORDER = [
  "engine/deck.js",
  "engine/marketEvents.js",
  "engine/difficulty.js",
  "engine/scoring.js",
  "engine/bots.js",
  "engine/roundEngine.js",
  "engine/session.js",
  "engine/openOutcry.js",
  "ui/dom.js",
  "ui/stats.js",
  "ui/cardRenderer.js",
  "ui/screens/settings.js",
  "ui/screens/round.js",
  "ui/screens/summary.js",
  "ui/app.js",
];

const CSS_FILES_IN_ORDER = ["styles/tokens.css", "styles/layout.css", "styles/components.css"];

function stripModuleSyntax(src) {
  return src
    .replace(/^import\s*\{[^}]*\}\s*from\s*["'][^"']+["'];?\s*$/gm, "")
    .replace(/^export\s+function\b/gm, "function")
    .replace(/^export\s+const\b/gm, "const")
    .replace(/^export\s+\{[^}]*\};?\s*$/gm, "")
    .replace(/^export\s+/gm, "");
}

function readAll(files) {
  return files.map((f) => {
    const raw = readFileSync(join(ROOT, f), "utf8");
    return `// ---- ${f} ----\n` + stripModuleSyntax(raw);
  });
}

const jsBundle = readAll(JS_FILES_IN_ORDER).join("\n\n");
const cssBundle = CSS_FILES_IN_ORDER.map((f) => readFileSync(join(ROOT, f), "utf8")).join("\n\n");

const indexHtml = readFileSync(join(ROOT, "index.html"), "utf8");
const bodyMatch = indexHtml.match(/<body>([\s\S]*?)<script type="module">/);
if (!bodyMatch) throw new Error("Could not locate body markup in index.html");
const bodyMarkup = bodyMatch[1];

const titleMatch = indexHtml.match(/<title>([\s\S]*?)<\/title>/);
const title = titleMatch ? titleMatch[1] : "Trading Game";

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
