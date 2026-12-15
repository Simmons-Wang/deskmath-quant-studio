---
name: add-trading-game
description: >-
  Scaffold, wire, test, and verify a new trading game or game mode in
  DeskMath Quant Studio across the pure game engine, dual-backend store,
  GamesHub UI, Analytics workbench, and dual-viewport E2E harness. Use when
  adding a new trading game or extending the Games suite.
---

# Add Trading Game

Follow this end-to-end workflow and consult [references/game-wiring-checklist.md](./references/game-wiring-checklist.md) so every layer stays in sync.

1. **Implement pure game engine + unit tests**:
   - Create pure engine modules under `src/lib/games/<camelCase>/` (using deterministic seedable RNG helpers where applicable so tests are repeatable).
   - Add co-located `*.test.ts` files using `node:test` and `node:assert/strict`.
2. **Register unit tests**:
   - Add `"src/lib/games/<camelCase>"` to `GAME_DIRS` in `scripts/run-game-tests.ts`.
3. **Wire shared types & dual-backend persistence**:
   - Update `GameId`, `GAME_IDS`, `GAME_META`, and `isValidGameId` in `src/lib/games/types.ts`.
   - Verify `normalizeGameSession` and `computeGameStatsSummary` in `src/lib/games/types.ts`, `LocalJsonStore` + `GcpFirestoreStore` in `src/lib/server/store.ts`, and `src/app/api/games/sessions/route.ts` handle the new `gameId` cleanly.
4. **Build UI & analytics integration**:
   - Create `src/components/games/<PascalCase>Game.tsx` reusing shared primitives (`GameTimerBar`, `PlayingTile`, `NativeDialog`, `format.ts`) as appropriate.
   - Wire the new game tab/component into `src/components/games/GamesHub.tsx` and confirm `src/components/AnalyticsWorkbench.tsx` renders its summary stats properly.
   - Style with Vanilla CSS in `src/app/globals.css`, verifying responsive layout on both iPhone (`390x844`) and PC (`1280x800`) with zero horizontal overflow.
5. **Add E2E coverage**:
   - Extend `scripts/e2e-verify.ts` with smoke coverage for the new game on both viewports.
6. **Verify end-to-end**:
   - Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, and `npm run e2e`.
