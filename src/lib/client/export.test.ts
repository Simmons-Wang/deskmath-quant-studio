import { after, afterEach, before, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { api, hasAuthToken, setAuthTokenGetter } from "./api";

const BACKUP = '{\n  "sessions": [{ "id": "s-1", "note": "56 × 23" }]\n}';

// Answers like /api/export on a locked instance: no valid token, no data.
const server = http.createServer((req, res) => {
  const allowed = req.url === "/api/export" && req.headers.authorization === "Bearer good-token";
  res.writeHead(allowed ? 200 : 401, { "Content-Type": "application/json" });
  res.end(allowed ? BACKUP : JSON.stringify({ error: "Authentication required." }));
});

const realFetch = globalThis.fetch;

before(async () => {
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  // A browser resolves "/api/..." against the page; Node needs the origin spelled out.
  globalThis.fetch = (input, init) =>
    realFetch(new URL(String(input), `http://127.0.0.1:${port}`), init);
});

after(() => {
  globalThis.fetch = realFetch;
  server.closeAllConnections();
  server.close();
});

afterEach(() => setAuthTokenGetter(null));

test("the export carries the sign-in token and returns the backup unchanged", async () => {
  setAuthTokenGetter(async () => "good-token");
  const backup = await api.exportData();
  assert.equal(await backup.text(), BACKUP);
});

test("a refused export fails with the server's reason", async () => {
  setAuthTokenGetter(async () => "expired-token");
  await assert.rejects(api.exportData(), { message: "Authentication required." });
});

test("hasAuthToken tells a signed-in browser from an open instance", () => {
  assert.equal(hasAuthToken(), false);
  setAuthTokenGetter(async () => "good-token");
  assert.equal(hasAuthToken(), true);
});
