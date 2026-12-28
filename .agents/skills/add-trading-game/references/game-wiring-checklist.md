# Trading Game Wiring Checklist

Use this file-by-file checklist when adding a new game (`<snake_case>` ID, `<camelCase>` engine folder, `<PascalCase>` component):

1. **Engine (`src/lib/games/<camelCase>/`)**
   - Pure state/round/scoring modules with no DOM or server imports.
   - Co-located `*.test.ts` files covering round transitions, EV/NAV math, scoring, and edge cases via `node:test` + `node:assert/strict`.
2. **Test Runner (`npm run test:games`)**
   - Finds every `*.test.ts` under `src/lib/games` by itself; check that the new tests appear in its output.
3. **Domain Types & Persistence**
   - `src/lib/games/types.ts`: add to `GameId`, `GAME_IDS`, `GAME_META`, and `isValidGameId`.
   - `gameInput` in `src/lib/server/requests.ts`: verify payload validation accepts the new `gameId`, `mode`, `difficulty`, `unit`, and `metrics`.
   - `src/lib/server/store.ts`: confirm both `LocalJsonStore` and `GcpFirestoreStore` persist and aggregate the new game's sessions identically.
4. **Client UI & Styling**
   - `src/components/games/<PascalCase>Game.tsx`: call `onActiveChange(true|false)` during live rounds so `GamesHub` protects against accidental tab switches.
   - `src/components/games/GamesHub.tsx`: add render branch for `activeGame === "<snake_case>"` and pass `onSessionComplete` / `announce`.
   - `src/components/AnalyticsWorkbench.tsx`: verify per-game metrics cards/tables render the new game ID cleanly.
   - `src/app/globals.css`: keep mobile (`< 860px`) and desktop (`>= 860px`) grids overflow-free.
5. **Dual-Viewport E2E (`scripts/e2e-verify.ts`)**
   - Add a live round + session save flow check and horizontal overflow assertion (`scrollWidth <= clientWidth`).
6. **Verification Gate**
   - `npm run typecheck`
   - `npm run lint`
   - `npm test`
   - `npm run build`
   - `npm run e2e`
