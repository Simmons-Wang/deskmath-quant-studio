---
name: verify-release
description: >-
  Run the full pre-push and pre-deploy verification gate for DeskMath Quant
  Studio (git hygiene, typecheck, ESLint, domain and game unit tests, standalone
  Next.js build, and dual-viewport Playwright E2E). Use before pushing to main
  or deploying to Google Cloud Run.
---

# Verify Release

Run this verification sequence before pushing to `main` (which triggers `.github/workflows/deploy-gcp.yml`) or running `scripts/deploy-gcp.sh`. Consult [references/pre-deploy-checklist.md](./references/pre-deploy-checklist.md) for Cloud Run & security checks.

1. **Check working tree & secret hygiene**:
   - Run `git status` and `git diff --stat`.
   - Confirm no `.env*` files (except `.env.example`), `.local-data/` files, credentials, or unintended artifacts are staged or tracked.
2. **Run static checks and test suites in order**:
   - `npm run typecheck` (`tsc --noEmit`)
   - `npm run lint` (`eslint`)
   - `npm test` (`tsx scripts/test-domain.ts && tsx scripts/run-game-tests.ts`)
   - `npm run build` (`next build` with `output: "standalone"`)
   - `npm run e2e` (`tsx scripts/e2e-verify.ts`)
3. **Inspect E2E & health outputs**:
   - Verify `/api/health` readiness and zero horizontal overflow (`scrollWidth <= clientWidth`) passed for both iPhone (`390x844`) and PC (`1280x800`) viewports.
   - When UI or CSS changed, inspect screenshots generated in `.e2e-artifacts/`.
4. **Deployment note**:
   - Remind the user that pushing to `main` automatically runs `.github/workflows/deploy-gcp.yml` when repository variable `GCP_PROJECT_ID` is configured.
