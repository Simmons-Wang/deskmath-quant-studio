import { test } from "node:test";
import assert from "node:assert/strict";
import { createClientSessionId } from "./sessionPayload";

const UUID_V4 =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function assertUniqueV4Ids() {
  const ids = Array.from({ length: 500 }, () => createClientSessionId());
  for (const id of ids) assert.match(id, UUID_V4);
  assert.equal(new Set(ids).size, ids.length);
}

test("createClientSessionId returns unique v4 UUIDs", () => {
  assertUniqueV4Ids();
});

test("createClientSessionId works over plain http, where crypto.randomUUID is missing", (t) => {
  Object.defineProperty(globalThis.crypto, "randomUUID", {
    value: undefined,
    configurable: true,
  });
  t.after(() => Reflect.deleteProperty(globalThis.crypto, "randomUUID"));

  assertUniqueV4Ids();
});
