# Product Context — DeskMath Quant Studio

## Purpose
DeskMath Quant Studio is a personal quant-trading mental math trainer and trading-games workbench built with Next.js 16 (App Router), React 19, TypeScript, and Vanilla CSS, deployed on Google Cloud Run with local JSON or Cloud Firestore + GCS persistence.

## Audience & Usage Scene
- **Audience**: Quantitative trading candidates and desk practitioners training under time pressure.
- **Devices**: PC Chrome (`>= 860px`, sticky left navigation rail) and iPhone Chrome (`< 860px`, fixed bottom 5-tab navigation bar with safe-area insets; hidden during active Focus Mode drills/games).
- **Mode**: **Operate** — precision, calm scanability, predictable controls, and immediate task completion come first.

## Capabilities (All Preserved)
- **Train**: Integer arithmetic drills, 4 presets, custom operand ranges & timer, Voice modes (`Audio + Keys`, `Hands-Free`, blind audio), submission modes (`Enter`, `Auto at Digit Length`, `Exact Match Auto`), per-question cutoff, MCQ/numeric response format, 8 targeted skill drills, mistake replay, weak-pattern focus, 4 OT exam simulators, quant interview tracks, Probability & EV drills, and SM-2 spaced review.
- **Games**: ETF Arbitrage, Two-Way Market (Cards/Coins/Dice, Taking/Making), and 4-player Trading Game (Rotational & Open Outcry) with presets, custom parameters, stats, and worked rules.
- **Mistakes**: Filterable, sortable attempt history, mental decomposition inspector, sibling practice, reflection notes, and Coach handoff.
- **Coach**: Built-in deterministic quant coach + optional tiered Google Gemini coach, quick diagnostic prompts, adaptive weakness profile, and one-click recommended drill launches.
- **Analytics**: Session KPIs, industry benchmarks, operation/mode/probability breakdowns, weak pattern hotspots, throughput trend, session logs, and trading game stats.
- **Settings**: Theme (`System`/`Light`/`Dark`), slow-solve threshold, audio cues, speech rate, browser voice, Google Cloud Neural TTS, AI Coach engine/models/API key, JSON export, and history reset.

## UX Direction
- **Immediate start on defaults**: Common presets and primary `Start Drill` / `Start Game` actions sit cleanly above the fold.
- **Progressive disclosure over clutter**: Power options (submission tweaks, negative signs, custom ranges, targeted drills, exam options, probability options, how-to-play tables, advanced settings) live behind concise `<details>` disclosures and clean tabs without removing any feature.
- **Calm institutional density**: Fewer boxes, zero nested cards, no numbered section labels (`1. / 2. / 3.`), plain concise copy, and strict `>= 12px` functional text.
