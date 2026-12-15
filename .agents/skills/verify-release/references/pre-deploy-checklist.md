# Pre-Deploy Release Checklist

- **Environment & Secrets**
  - `.env.example` documents any new environment variables added to the server or client.
  - No `.env`, `.env.local`, service-account JSON, or `.local-data/` files are tracked by git.
- **Auth Lockdown (`src/lib/server/auth.ts`)**
  - Every API route except `/api/health` and `/api/auth/config` enforces `verifyApiRequest(request)`.
  - `AUTH_REQUIRED=true` + `ALLOWED_EMAILS` behavior remains intact when enabled.
- **Dual-Backend Storage Parity (`src/lib/server/store.ts`)**
  - `LocalJsonStore` and `GcpFirestoreStore` implement matching schemas, queries, and defaults.
  - `ALLOW_LOCAL_AI_FALLBACK` works when `GEMINI_API_KEY` is absent.
- **Container & Standalone Build (`Dockerfile`, `next.config.ts`)**
  - `npm run build` succeeds with `output: "standalone"`.
  - `npm run e2e` passes against `.next/standalone/server.js` on both `390x844` (iPhone) and `1280x800` (PC).
