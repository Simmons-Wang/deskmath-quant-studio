# DeskMath Quant Studio (Next.js 16 + Google Cloud)

Full-stack quantitative trading mental-math trainer built with **Next.js 16 (App Router, standalone TypeScript, Vanilla CSS)** and engineered exclusively for **Google Cloud** (`Cloud Run`, `Cloud Firestore`, `Cloud Storage`, `Secret Manager`, `Gemini API`, optional `Firebase Auth` & `Cloud Text-to-Speech`), optimized for both **PC Chrome** and **iPhone Chrome (iOS WebKit)**.

[![Run on Google Cloud](https://deploy.cloud.run/button.svg)](https://deploy.cloud.run/?git_repo=https://github.com/Simmons-Wang/deskmath-quant-studio&revision=main)

## Key Features
- **Mixed Integer Operations (`+`, `−`, `×`, `÷`)**: 3-digit addition (`154 + 353`), 2×2 multiplication (`56 × 23`), integer subtraction (with optional negative results + iPhone `±` sign toggle), and exact integer division (`1288 ÷ 23`).
- **Dual Training Modes**:
  - **Visual Mode**: High-contrast tabular equation stage with real-time pace bar and live attempt tape.
  - **Voice: Audio + Keys**: Spoken equations (`0.8×–2.0×`) via Web Speech or Google Cloud Neural TTS with Blind Audio toggle and split timing (`reactionMs` vs post-speech `processingMs`).
  - **Voice: Hands-Free**: Speech synthesis + `SpeechRecognition` integer/command parser (`skip`, `repeat`, `stop`) with seamless keyboard/keypad fallback.
- **Beyond Arithmetic**:
  - **OT Exams & Quant Tracks**: Timed screens in the style of trading-firm online tests (such as Optiver 80-in-8) with their scoring rules, plus tracks for decimals and fractions, sequences, estimation, chained totals and options math.
  - **Probability & EV**: Dice, cards, Bayes, expected value, stopping and odds drills at three difficulty levels.
  - **Spaced Review**: Missed and slow problems come back as review cards on a spaced-repetition schedule.
- **Mistake Review & Tiered Google Gemini Coach**:
  - Filterable, sortable mistake & slow-solve workbench (`Carry / Place-Value Slip`, `Units-Digit Slip`, `Sign Inversion`, `Slow Process Speed`), step-by-step left-to-right mental trick decomposition, trader notes, and inline **Practice Similar** sibling drills.
  - Tiered **Google AI Gemini** coach (`GEMINI_PRIMARY_MODEL` for deep bottleneck diagnostics & drill plans; `GEMINI_LITE_MODEL` for fast mistake Q&A) with deterministic fallback (`ALLOW_LOCAL_AI_FALLBACK=true`).
- **PC Chrome & iPhone Chrome Adaptive Shell**:
  - Single semantic `<nav className="app-nav">` rendering as a fixed 5-column bottom tab bar on iPhone (`< 860px`) with safe-area insets and as a sticky `232px` left rail on PC (`>= 860px`).
  - Installable iOS/Desktop PWA (`manifest.webmanifest`, `apple-touch-icon.png`).
- **Trading Games Suite (`Games` view + dual-backend `gameSessions` persistence)**:
  - **ETF Arbitrage**: Weighted basket NAV estimation, bid/ask mispricing, speed bonus race against 3 AI traders.
  - **Two-Way Market**: Cards, coin flips, and dice in Market Taking and Market Making modes with EV reference and P&L/responsiveness checks.
  - **Trading Game**: Rotational and Open Outcry market making on partially hidden hands against 3 bots with market events and self-reported P&L verification.
  - **Poker Lab**: Texas Hold'em basics, outs, pot odds, EV, preflop ranges and postflop spots, plus live heads-up play.
  - Game session stats persist across both `LocalJsonStore` and `GcpFirestoreStore` (`/api/games/sessions`) and surface in **Analytics**.
- **Backup & Restore**: Settings → Data exports your drills, notes, review cards, coach messages, game results and preferences as one JSON file, and restores them on any instance. Of your Gemini key, the file holds only the first and last four characters. A restore only adds what is missing, except that a review card reviewed more recently in the backup replaces the older one.

---

## Deploy 24/7 to `https://...run.app` (Google Cloud Run)

### Option A: One-Click "Run on Google Cloud"
Click the **[Run on Google Cloud](https://deploy.cloud.run/?git_repo=https://github.com/Simmons-Wang/deskmath-quant-studio&revision=main)** button above (uses [`app.json`](app.json) and builds [`Dockerfile`](Dockerfile) directly in your Google Cloud project).

> The button always deploys an **open** instance: anyone with the URL can read, change and delete your training data. To restrict it, follow [Lock the app to your own Google account](#lock-the-app-to-your-own-google-account).

### Option B: Open in Google Cloud Shell & Run Full Provisioning Script
Open **[Open in Cloud Shell](https://shell.cloud.google.com/cloudshell/editor?cloudshell_git_repo=https://github.com/Simmons-Wang/deskmath-quant-studio&cloudshell_git_branch=main&cloudshell_workspace=.)**, which clones this public repository automatically, then run:

```bash
chmod +x scripts/deploy-gcp.sh
./scripts/deploy-gcp.sh
```

[`scripts/deploy-gcp.sh`](scripts/deploy-gcp.sh) automatically configures:
1. **APIs**: Cloud Run, Cloud Build, Artifact Registry, Firestore, Cloud Storage, Secret Manager, and Cloud Text-to-Speech.
2. **Least-Privilege Service Account**: `roles/datastore.user` on the project, `roles/storage.objectAdmin` on the app's own bucket only, and `roles/secretmanager.secretAccessor` on its own Gemini key only. Versions before 29 December 2026 granted the last two on the whole project, and a new deploy does not take them back. After that deploy, run this once for each of the two roles:

   ```bash
   gcloud projects remove-iam-policy-binding your-project-id \
     --member=serviceAccount:deskmath-runner@your-project-id.iam.gserviceaccount.com \
     --role=roles/secretmanager.secretAccessor --condition=None
   ```

3. **Cloud Firestore (Native, `us-central1`)** & **GCS Bucket** (uniform bucket-level access).
4. **Artifact Registry** with a cleanup policy that keeps this service's latest 2 images and deletes older ones within about a day (to stay near the Always-Free 0.5 GB limit). Cloud Run keeps its own copy of the images it runs.
5. **Secret Manager** (`deskmath-gemini-api-key`, when provided) + **Cloud Run** deployment (`--min-instances=0 --max-instances=2 --cpu=1 --memory=512Mi`) + live `/api/health` smoke check.

### Option C: Auto-Deploy via GitHub Actions
Push/manual trigger via [`.github/workflows/deploy-gcp.yml`](.github/workflows/deploy-gcp.yml) after setting repository variable `GCP_PROJECT_ID` and secret `GCP_SA_KEY` (and optional `GEMINI_API_KEY`). It deploys only after the [CI checks](#continuous-integration) pass.

### Lock the app to your own Google account
A new deployment is open: anyone with the URL can read, change and delete your training data. To require Google sign-in and admit only the addresses you list:

1. In the [Firebase console](https://console.firebase.google.com/), add Firebase to your Google Cloud project.
2. Under **Authentication → Sign-in method**, enable **Google**.
3. Under **Project settings → General → Your apps**, register a web app and copy its `apiKey`, `authDomain`, `projectId` and `appId`. These identify the app and are not secrets.
4. Deploy with those values. Separate several addresses with commas:

   ```bash
   PROJECT_ID=your-project-id \
   AUTH_REQUIRED=true \
   ALLOWED_EMAILS=you@example.com \
   NEXT_PUBLIC_FIREBASE_API_KEY=your-api-key \
   NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your-project-id.firebaseapp.com \
   NEXT_PUBLIC_FIREBASE_PROJECT_ID=your-project-id \
   NEXT_PUBLIC_FIREBASE_APP_ID=your-app-id \
   ./scripts/deploy-gcp.sh
   ```

   To lock an instance you already have, also pass its `REGION` and `SERVICE_NAME` if they are not `us-central1` and `deskmath-quant-studio`. Otherwise you get a second, locked service and the first one stays open.

5. Under **Authentication → Settings → Authorized domains**, add the `...run.app` domain that the script prints (without `https://`). Google sign-in fails until you do.

The service keeps these settings: later deploys that leave them out do not unlock it. To open the app again, deploy with `AUTH_REQUIRED=false`. For Option C, set the same names as GitHub repository variables; a variable that is set there is applied on every deploy.

---

## Local Development & Verification

```bash
npm install
npm run dev          # Local dev with STORAGE_BACKEND=local (.local-data/)
npm run typecheck    # tsc --noEmit
npm run lint         # ESLint
npm test             # Domain & storage checks, then every *.test.ts under src/ and scripts/
npm run test:games   # Trading-game engine unit tests only (src/lib/games)
npm run build        # Next.js 16 standalone production build
npm run e2e          # Dual-viewport Playwright E2E (iPhone 390x844 + PC 1280x800)
```

### Continuous Integration
[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs the typecheck, lint, tests, production build and E2E on every pull request. Pushes to `main` run the same checks through the deploy workflow, even when no Google Cloud project is configured.
