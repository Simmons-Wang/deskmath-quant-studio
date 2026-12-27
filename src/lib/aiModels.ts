/**
 * Default Gemini model IDs. This is the only place application code names them;
 * .env.example, cloudbuild.yaml and scripts/deploy-gcp.sh repeat them for deploys,
 * and src/lib/aiModels.test.ts fails if any of those drift.
 */
export const DEFAULT_GEMINI_PRIMARY_MODEL = "gemini-3.8-flash";
export const DEFAULT_GEMINI_LITE_MODEL = "gemini-3.5-flash-lite";
