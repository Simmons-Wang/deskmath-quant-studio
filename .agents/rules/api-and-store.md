---
trigger: glob
globs: "**/src/app/api/**/*.ts, **/src/lib/server/**/*.ts"
---

# API Routes & Server Store Guardrails

- Every App Router route handler under `src/app/api/` must export `export const dynamic = "force-dynamic";`.
- Every protected API route must call `const caller = await verifyApiRequest(request);` before reading or mutating state, and return `NextResponse.json({ error: caller.error }, { status: caller.status })` when `!caller.authorized`. Only `/api/health` and `/api/auth/config` are intentionally unauthenticated.
- Validate all incoming request payloads explicitly at route boundaries and return `NextResponse.json({ error: "..." }, { status: 400 })` on invalid inputs.
- Never expose raw `geminiApiKey`, credentials, or internal stack traces in `PublicSettings`, `/api/export`, `/api/data`, or HTTP error responses.
- Keep `LocalJsonStore` and `GcpFirestoreStore` in `src/lib/server/store.ts` identical in behavior for every schema, query, and mutation change, and add matching assertions in `scripts/test-domain.ts`.
- Keep deterministic offline fallback functional in `src/lib/server/gemini.ts` whenever `ALLOW_LOCAL_AI_FALLBACK=true` or no Gemini API key is configured.
