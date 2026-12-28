import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { NextRequest } from "next/server";
import { GET, POST } from "@/app/api/sessions/route";
import { getStore } from "./store";

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "deskmath-route-"));
after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
// The route's store is created on first use, so this is in time.
process.env.LOCAL_DATA_DIR = dataDir;
delete process.env.STORAGE_BACKEND;
delete process.env.AUTH_REQUIRED;

function post(clientSessionId?: unknown) {
  return POST(
    new NextRequest("http://localhost/api/sessions", {
      method: "POST",
      body: JSON.stringify({
        clientSessionId,
        attempts: [
          { op: "mul", a: 12, b: 13, userAnswer: 1, status: "wrong", mode: "visual", reactionMs: 900 },
        ],
      }),
    }),
  );
}

test("POST /api/sessions stores a session that is sent twice once", async () => {
  const id = "3f2b8c1e-5d47-4a90-9c61-0b7de2f4a835";
  const first = await post(id);
  const second = await post(id);
  assert.equal(first.status, 201);
  assert.equal(second.status, 201);
  const saved = await first.json();
  assert.equal(saved.session.id, id);
  assert.deepEqual(await second.json(), saved);
  assert.equal((await getStore().getSessions()).length, 1);
});

test("POST /api/sessions still accepts a session without a clientSessionId", async () => {
  const response = await post();
  assert.equal(response.status, 201);
  assert.match((await response.json()).session.id, /^[0-9a-f-]{36}$/);
});

test("GET /api/sessions turns any limit into a whole number from 1 to 500", async (t) => {
  const asked: Array<number | undefined> = [];
  t.mock.method(getStore(), "getSessions", async (limit?: number) => {
    asked.push(limit);
    return [];
  });
  for (const limit of ["1.5", "-1", "0", "9999", "abc", "40"]) {
    await GET(new NextRequest(`http://localhost/api/sessions?limit=${limit}`));
  }
  assert.deepEqual(asked, [2, 1, 1, 500, 30, 40]);
});

test("POST /api/sessions rejects a clientSessionId that is not a UUID", async () => {
  const before = (await getStore().getSessions()).length;
  for (const bad of ["", "abc", "../../settings", 7, null, {}]) {
    const response = await post(bad);
    assert.equal(response.status, 400, `accepted ${JSON.stringify(bad)}`);
    assert.match((await response.json()).error, /clientSessionId/);
  }
  assert.equal((await getStore().getSessions()).length, before);
});
