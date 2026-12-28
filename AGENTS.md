<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## DeskMath Quant Studio — Project Guide

Full-stack quantitative mental-math & trading-games trainer built with **Next.js 16 (App Router, `output: "standalone"`)**, **React 19**, **TypeScript (`strict`)**, and **Vanilla CSS** (`src/app/globals.css`), targeting both **PC Chrome (`>= 860px`)** and **iPhone Chrome (`< 860px`)** on **Google Cloud Run**.

### Commands
- Dev server: `npm run dev` (uses `STORAGE_BACKEND=local` and `.local-data/`)
- Typecheck: `npm run typecheck` (`tsc --noEmit`)
- Lint: `npm run lint` (`eslint`)
- All unit/domain tests: `npm test` (`tsx scripts/test-domain.ts && tsx scripts/run-game-tests.ts`)
- Trading-game tests only: `npm run test:games`
- Production build: `npm run build`
- Dual-viewport Playwright E2E: `npm run e2e` (`tsx scripts/e2e-verify.ts`, requires prior `npm run build`)

### Architecture Map
- `src/app/api/` — Next.js 16 App Router API routes (`force-dynamic`).
- `src/lib/server/` — `auth.ts` (optional Firebase Admin token check + `ALLOWED_EMAILS`), `store.ts` (`DeskMathStore` interface implemented by `LocalJsonStore` and `GcpFirestoreStore`), `gemini.ts` (tiered `@google/genai` coach + deterministic local fallback), `requests.ts` (shapes of the JSON bodies that routes accept), `backup.ts` (streamed export), `log.ts` (error logs without keys or private text).
- `src/lib/math.ts`, `src/lib/quantDrills.ts` & `src/lib/probDrills.ts` — mental-math, quant and probability problem generation, error classification, and spaced repetition.
- `src/lib/fields.ts` & `src/lib/backupFormat.ts` — field checks shared by requests and backups. A new field on a stored record needs a check here before it compiles.
- `src/lib/games/` — pure game engines (`etfArbitrage`, `marketGame`, `tradingGame`, `pokerGame`) with co-located `*.test.ts` and shared `types.ts`.
- `src/components/` & `src/components/games/` — client workbenches and game UIs styled with Vanilla CSS in `src/app/globals.css`.

### Core Invariants
- **Dual-backend parity**: Keep `LocalJsonStore` (`STORAGE_BACKEND=local`, `.local-data/`) and `GcpFirestoreStore` (`STORAGE_BACKEND=gcp`, Cloud Firestore + GCS) in strict parity for all persisted entities (`sessions`, `attempts`, `coachMessages`, `gameSessions`, `spacedCards`, `settings`).
- **Adaptive shell**: Preserve the single semantic `<nav className="app-nav">` (fixed 5-column bottom tab bar `< 860px` with safe-area insets for iPhone Chrome/WebKit; sticky `232px` left rail `>= 860px` for PC Chrome) with zero horizontal overflow on both `390x844` and `1280x800` viewports.
- **Offline AI fallback**: Preserve `ALLOW_LOCAL_AI_FALLBACK` behavior in `src/lib/server/gemini.ts` so coaching works without a live Gemini API key.
- **Protected files**: Do not edit `.env*` (except `.env.example`), `package-lock.json`, or `tsconfig.tsbuildinfo` directly.
