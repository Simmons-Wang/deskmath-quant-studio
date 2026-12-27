import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  DEFAULT_GEMINI_LITE_MODEL,
  DEFAULT_GEMINI_PRIMARY_MODEL,
} from "./aiModels";

const DEPLOY_FILES = [".env.example", "cloudbuild.yaml", "scripts/deploy-gcp.sh"];
const APP_FILES = [
  "src/components/DeskMathStudio.tsx",
  "src/lib/server/gemini.ts",
];

function modelIdsIn(file: string): string[] {
  const text = fs.readFileSync(path.resolve(file), "utf8");
  return [...new Set(text.match(/gemini-\d[\w.-]*/g) ?? [])].sort();
}

for (const file of DEPLOY_FILES) {
  test(`${file} names exactly the default Gemini models`, () => {
    assert.deepEqual(
      modelIdsIn(file),
      [DEFAULT_GEMINI_LITE_MODEL, DEFAULT_GEMINI_PRIMARY_MODEL].sort(),
    );
  });
}

for (const file of APP_FILES) {
  test(`${file} takes model names from aiModels.ts`, () => {
    assert.deepEqual(modelIdsIn(file), []);
  });
}
