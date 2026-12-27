import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { api } from "./api";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

function answerWith(status: number, contentType: string, body: string) {
  globalThis.fetch = async () =>
    new Response(body, { status, headers: { "Content-Type": contentType } });
}

test("an error page in HTML is reported by its status, not its markup", async () => {
  answerWith(503, "text/html; charset=UTF-8", "<html><title>503 Server Error</title></html>");
  await assert.rejects(api.getOverview(), { message: "Request failed (503)" });
});

test("errors the API explains keep their explanation", async () => {
  answerWith(403, "application/json", JSON.stringify({ error: "Not on the list." }));
  await assert.rejects(api.getOverview(), { message: "Not on the list." });
  answerWith(500, "text/plain", "Storage is unavailable.");
  await assert.rejects(api.getOverview(), { message: "Storage is unavailable." });
});
