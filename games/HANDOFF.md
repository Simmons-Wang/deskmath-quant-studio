# Trading Games — Windows & Antigravity GCP Rebuild Handoff

Portable technical handoff for moving the three staged vanilla JS/HTML/CSS trading games from WSL to Windows, rebuilding them natively inside **DeskMath Quant Studio** (`Next.js 16` + `React 19` + `TypeScript` + `Vanilla CSS`) with Antigravity, and deploying to **Google Cloud Run**.

Repository: `https://github.com/Simmons-Wang/deskmath-quant-studio`

---

## 1. Overview & Current State

- The three standalone games under `games/` were built on WSL with zero runtime dependencies, native ES modules, and Node's built-in `node:test` runner (`106` passing unit tests across `12` test files).
- They were staged verbatim on branch `feat/import-trading-games` (Pull Request `#1` into `main`).
- Only two root configuration files were touched during staging:
  - `eslint.config.mjs`: added `"games/**"` to `globalIgnores` so Next.js ESLint rules do not run against the unmodified standalone vanilla JS/MJS modules.
  - `package.json`: added `"test:games": "node --test games/*/engine/*.test.js"` without modifying `"test"` or adding `"type": "module"`.
- Unrelated personal study notes, standalone payoff HTML files, raw screenshots, spec docs, and editor/assistant settings were intentionally excluded from this public repository. If any of those local files are still needed on Windows, transfer them separately rather than committing them here.

---

## 2. Windows Setup & Portability Gotchas

### Prerequisites
- **Node.js 24 LTS** (matches `Dockerfile`'s `node:24-alpine` and automatic ES module syntax detection without `"type": "module"`).
- **Git for Windows** (`core.autocrlf input` recommended so LF line endings are preserved).
- **GitHub CLI (`gh`)** and optional **Google Cloud SDK (`gcloud`)** for Cloud Build / Cloud Run commands.

### Clone & Local Setup (PowerShell)

Clone into a native Windows path (for example `C:\dev\deskmath-quant-studio`) rather than running Node/Next.js builds across `\\wsl$\`:

```powershell
git config --global core.autocrlf input
mkdir C:\dev -Force
cd C:\dev
git clone https://github.com/Simmons-Wang/deskmath-quant-studio.git
cd deskmath-quant-studio

# If PR #1 is still open, check out the staging branch:
git checkout feat/import-trading-games

npm ci
Copy-Item .env.example .env.local
```

With `.env.example` copied to `.env.local`, local development defaults to `STORAGE_BACKEND=local` (writing JSON files to `.local-data/`) and `ALLOW_LOCAL_AI_FALLBACK=true`.

### Windows Gotchas
- **`test:games` globs in PowerShell / `cmd.exe`:** Node 24's `node --test` resolves `games/*/engine/*.test.js` natively. If a shell wrapper alters glob expansion, run `node --test "games/*/engine/*.test.js"` or in PowerShell:
  ```powershell
  node --test (Get-ChildItem games\*\engine\*.test.js).FullName
  ```
- **Benign `MODULE_TYPELESS_PACKAGE_JSON` warnings:** Node prints a warning when executing ES module `.js` files without `"type": "module"`. Keep it that way — do **not** add `"type": "module"` to the root `package.json`, as Next.js expects the existing module setup until the engines are ported to TypeScript under `src/lib/`.
- **LF line endings:** Keep LF line endings across `scripts/*.sh` so Cloud Shell, GitHub Actions, and Linux containers execute them cleanly.
- **Bash-only scripts:** `scripts/deploy-gcp.sh` and `scripts/cloudrun-button-precreate.sh` require Git Bash, WSL, or Google Cloud Shell. `cloudbuild.yaml`, the one-click Cloud Run deploy (`app.json`), and `.github/workflows/deploy-gcp.yml` do not require a local Bash shell on Windows.
- **E2E tests:** `npm run e2e` (`scripts/e2e-verify.ts`) uses `playwright-core` and requires a local Chrome/Chromium browser installed.

---

## 3. Staged Game Inventory & Engine Contracts

All three engines are pure, zero-DOM ES modules that accept injected `rng` functions for deterministic unit testing (`106` total passing tests across `12` test files). Each game also ships a standalone `index.html`, `styles/`, `ui/`, and a single-file bundler `build_artifact.mjs` -> `artifact.html` (can be previewed directly in a browser or by serving `games/` with a static server before rebuilding).

> **Note:** Each game's `styles/tokens.css` defines a standalone visual palette. Replace those tokens with DeskMath's `src/app/globals.css` theme tokens during the native React rebuild.

### 3.1 `games/etf_arbitrage/` — ETF Arbitrage Game (`4` test files)
- **Engines (`engine/`):** `basket.js`, `difficulty.js`, `scoring.js`, `aiTrader.js`, `roundEngine.js`, `session.js`
- **Key constants:** `BASKET_TEMPLATES`, `DIFFICULTIES`, `AI_PERSONALITIES`, `TRANSACTION_COST = 10`, `SPEED_BONUS_MULT = 1.2`
- **Key exports:**
  - Config & session: `resolveDifficulty`, `customDifficulty`, `createSession`
  - Basket & pricing: `createBasket`, `randomWeights`, `evolvePrices`, `computeNav`, `deriveQuote`, `round2`
  - Round & AI: `setupRound`, `decideAiAction`, `sharpenedAi`, `simulateAiDecisions`
  - Scoring & summary: `grossPnl`, `netPnl`, `correctAction`, `isActionCorrect`, `speedBonusWinner`, `resolveRound`, `recordRound`, `summarize`, `finalRankings`, `playerPlace`
- **UI & persistence:** `index.html`, `ui/`, `styles/`; persists lifetime stats via `localStorage` key `etfArbitrage.stats.v1` (`ui/stats.js`).
- **Bundler:** `node games/etf_arbitrage/build_artifact.mjs` -> `games/etf_arbitrage/artifact.html`

### 3.2 `games/market_game/` — Two-Way Market (`1` test file)
- **Scope:** Cards, coin, and dice sub-games; Market Taking and Market Making modes.
- **Engines (`engine/` & `games/`):** `engine/randomizer.js`, `engine/shuffle.js`, `engine/roundEngine.js`, `engine/scoring.js`, `games/cards.js`, `games/coin.js`, `games/dice.js`
- **Key exports:**
  - Randomizers & deck utils: `registerRandomizer`, `getRandomizer`, `listRandomizers`, `cardsRandomizer`, `coinRandomizer`, `diceRandomizer`, `RANKS`, `SUITS`, `shuffle`, `pickHiddenIndices`
  - Session & round loop: `createSession(startBudget = 500)`, `dealRound`, `applyMarketEvent`, `quoteAround`, `takingPnl`, `simulateCounterparty`, `isResponsiveMove`, `round2`, `clamp`
  - Scoring: `applyPnl`, `takingResults`, `makingResults`
- **UI & persistence:** `index.html`, `ui/`, `styles/`; no `localStorage` persistence yet.
- **Bundler:** `node games/market_game/build_artifact.mjs` -> `games/market_game/artifact.html`

### 3.3 `games/trading_game/` — Trading Game (`7` test files)
- **Scope:** Partially hidden hand of cards traded against 3 bots in Rotational or Open Outcry mode.
- **Engines (`engine/`):** `deck.js`, `difficulty.js`, `marketEvents.js`, `openOutcry.js`, `bots.js`, `scoring.js`, `roundEngine.js`, `session.js`
- **Key constants:** `DIFFICULTIES`, `EVENT_TYPES`, `PLAYER_IDS = ["p1", "p2", "p3", "p4"]`, `HUMAN_ID = "p2"`, `STARTING_BUDGET = 500`, `MIN_CARD_VALUE = 2`, `MAX_CARD_VALUE = 14`, `DEFAULT_EXPECTED_VALUE = 8`, `RANKS`, `SUITS`
- **Key exports:**
  - Config & session: `resolveDifficulty`, `customDifficulty`, `createSession`, `isHuman`, `playerName`, `finalRankings`, `humanPlace`, `recordRound`
  - Cards & events: `dealCards`, `maybeTriggerEvent`, `eventLabel`, `eligibleRanksAndSuits`, `expectedCardValue`, `maxCardValue`, `minCardValue`
  - Round & bots: `rotationalMaker`, `dealRound`, `trueValueOf`, `resolveOpenOutcryWinner`, `botQuote`, `botTradeDecision`, `botReactionTime`
  - Validation & scoring: `isValidQuote`, `maxPossibleValue`, `isOrderValid`, `traderPnl`, `makerPnl`, `theoreticalValue`, `makerOutcomeQuality`, `resolveRound`, `round2`
- **UI & persistence:** `index.html`, `ui/`, `styles/`; persists lifetime stats via `localStorage` key `tradingGame.stats.v1` (`ui/stats.js`).
- **Bundler:** `node games/trading_game/build_artifact.mjs` -> `games/trading_game/artifact.html`

---

## 4. Target DeskMath Architecture & GCP Deployment Hooks

### Stack & Conventions
- **Framework:** Next.js `16.4.6` (App Router, `output: "standalone"` in `next.config.ts`), React `19.3.0`, TypeScript `5` (`strict: true`), Vanilla CSS (no Tailwind), `lucide-react` icons.
- Check `AGENTS.md` and `node_modules/next/dist/docs/` before modifying Next.js routes or App Router files.

### Shell & Styling Integration
- **Shell (`src/components/DeskMathStudio.tsx`):** Manages `activeView` (`"train" | "mistakes" | "coach" | "analytics"`), `isDrillRunning`, and a single semantic `<nav className="app-nav">` that renders as a sticky `232px` left rail on PC (`>= 860px`) and a fixed bottom tab bar on iPhone/mobile (`< 860px`).
  - Recommendation: add **one** `"games"` nav view backed by a `GamesHub` switcher for all three games so the mobile bottom tab bar remains uncluttered.
- **Styling (`src/app/globals.css`):** Uses `light-dark(...)` CSS variables paired with `:root:has(> head > meta[name="color-scheme"][content="light"|"dark"])` overrides, `--target-size` (`44px` on `pointer: coarse`), and shared layout classes (`.panel`, `.panel-subtle`, `.btn`, `.btn-primary`).

### Server Persistence & Auth
- `src/lib/server/store.ts` defines the `DeskMathStore` interface and `getStore()`, implemented identically by:
  - `LocalJsonStore` (`STORAGE_BACKEND=local`, stored in `.local-data/`)
  - `GcpFirestoreStore` (`STORAGE_BACKEND=gcp`, Cloud Firestore + Cloud Storage bucket `$PROJECT_ID-deskmath-media`)
- When moving game stats from `localStorage` to the backend:
  1. Add new methods/types to `DeskMathStore` and implement them in **both** `LocalJsonStore` and `GcpFirestoreStore`.
  2. Expose API routes under `src/app/api/games/...` guarded by `src/lib/server/auth.ts` (for optional `AUTH_REQUIRED=true` / `ALLOWED_EMAILS`).
  3. Call them from the client via `src/lib/client/api.ts` using `getAuthHeaders()`.

### GCP Deployment Paths
- **`Dockerfile`:** Multi-stage `node:24-alpine` build copying `public/`, `.next/standalone`, and `.next/static` and running `node server.js` on port `8080`. Raw `games/` files are **not** included in the final runtime container image.
- **`app.json`:** One-click Cloud Run deployment (`512Mi`, `1` vCPU, `concurrency: 40`, `max-instances: 2`, `STORAGE_BACKEND=gcp`, `ALLOW_LOCAL_AI_FALLBACK=true`, optional `GEMINI_API_KEY`).
- **`cloudbuild.yaml`:** Cloud Build -> Artifact Registry (`us-central1` / `deskmath-repo`) -> Cloud Run (`deskmath-quant-studio`). Runnable from Windows with:
  ```powershell
  $sha = git rev-parse --short HEAD
  gcloud builds submit --config cloudbuild.yaml --substitutions=COMMIT_SHA=$sha
  ```
- **`.github/workflows/deploy-gcp.yml`:** Auto-deploys on pushes to `main` (or `workflow_dispatch`) when `vars.GCP_PROJECT_ID` and `secrets.GCP_SA_KEY` are configured.
- **`scripts/deploy-gcp.sh`:** Full initial GCP provisioning (APIs, least-privilege service account, Firestore Native, GCS bucket, Artifact Registry cleanup policy, Secret Manager, Cloud Run). Run from Google Cloud Shell, Git Bash, or WSL.

---

## 5. Recommended Rebuild Sequence (Antigravity on Windows)

1. **Port engines to strict TypeScript:** Move pure game logic into `src/lib/games/etfArbitrage/`, `src/lib/games/marketGame/`, and `src/lib/games/tradingGame/`, keeping deterministic `rng` injection and zero DOM dependencies.
2. **Migrate unit tests:** Port the `106` engine tests to TypeScript (via `tsx`) so they run under `npm test` (or update `test:games` to point to the TypeScript test suite).
3. **Build native React components:** Create `src/components/games/GamesHub.tsx`, `EtfArbitrageGame.tsx`, `MarketGame.tsx`, and `TradingGame.tsx` using `src/app/globals.css` tokens, wire a `"games"` view into `DeskMathStudio.tsx`, support desktop keyboard workflows + mobile `390×844` (`44px` touch targets), clean up active timers on unmount/tab switch, and guard active rounds like `isDrillRunning`.
4. **Integrate persistence & analytics:** Optionally read/migrate existing `localStorage` keys (`etfArbitrage.stats.v1`, `tradingGame.stats.v1`) during transition, then store game sessions in `DeskMathStore` (`LocalJsonStore` + `GcpFirestoreStore`) via `/api/games/...` and `src/lib/client/api.ts`, surfacing summaries in `AnalyticsWorkbench.tsx` (and optional coaching via `src/lib/server/gemini.ts`).
5. **Clean up staging artifacts:** Once integrated and verified, remove `games/`, remove `"games/**"` from `eslint.config.mjs`, remove or update `test:games` in `package.json`, and document the Games module in `README.md`.
6. **Verify & deploy to GCP:** Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, and `npm run e2e` (desktop + mobile), then deploy via `cloudbuild.yaml`, GitHub Actions, or `scripts/deploy-gcp.sh` and confirm `GET /api/health`.

---

## 6. Starter Prompt for Antigravity on Windows

Paste this into Antigravity after opening the cloned `deskmath-quant-studio` workspace on Windows:

```text
Read games/HANDOFF.md and AGENTS.md first.
Let's natively integrate the three staged games under games/ (etf_arbitrage, market_game, trading_game) into DeskMath Quant Studio:
1. Port their pure engines and 106 unit tests into strict TypeScript under src/lib/games/.
2. Build native React UI components under src/components/games/ using src/app/globals.css theme tokens (PC >=860px and iPhone 390x844 responsive, 44px coarse touch targets, clean timer lifecycle), and mount them behind a single "Games" view in src/components/DeskMathStudio.tsx.
3. Persist game sessions in both LocalJsonStore and GcpFirestoreStore in src/lib/server/store.ts via protected API routes, and surface game stats in AnalyticsWorkbench.tsx.
4. Once verified with typecheck, lint, unit tests, build, and dual-viewport Playwright E2E, remove the legacy games/ staging folder and prepare for Cloud Run deployment.
```
