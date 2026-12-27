import { after, before, test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { NextRequest } from "next/server";
import { LocalJsonStore } from "@/lib/server/store";

/** Everything else must ask for sign-in. */
const PUBLIC_ROUTES = ["/api/auth/config", "/api/health"];

const METHODS = ["GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"];
const API_DIR = path.resolve("src/app/api");

type Handler = (
  request: NextRequest,
  context: { params: Promise<Record<string, string>> },
) => Promise<Response>;

/** Every route handler file, by the path it serves. */
const routes = fs
  .readdirSync(API_DIR, { recursive: true, encoding: "utf8" })
  .filter((file) => /^route\.[jt]sx?$/.test(path.basename(file)))
  .map((file) => ({
    route: `/api/${path.dirname(file).replaceAll(path.sep, "/")}`,
    file: path.join(API_DIR, file),
  }))
  .sort((a, b) => a.route.localeCompare(b.route));

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "deskmath-sign-in-"));
const TEST_ENV = {
  AUTH_REQUIRED: "true",
  ALLOWED_EMAILS: "you@example.com",
  STORAGE_BACKEND: "local",
  LOCAL_DATA_DIR: dataDir,
};
const savedEnv = Object.keys(TEST_ENV).map((name) => [name, process.env[name]] as const);
before(() => {
  Object.assign(process.env, TEST_ENV);
});
after(() => {
  for (const [name, value] of savedEnv) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  fs.rmSync(dataDir, { recursive: true, force: true });
});

async function handlersOf(file: string): Promise<Array<[string, Handler]>> {
  const exported = (await import(pathToFileURL(file).href)) as Record<string, Handler>;
  const handlers = METHODS.filter((method) => method in exported).map(
    (method): [string, Handler] => [method, exported[method]],
  );
  assert.ok(handlers.length > 0, `${file} exports no handler`);
  return handlers;
}

function callWithoutToken(route: string, method: string, handler: Handler): Promise<Response> {
  const body = ["GET", "HEAD"].includes(method) ? undefined : "{}";
  return handler(new NextRequest(`http://localhost${route}`, { method, body }), {
    params: Promise.resolve({}),
  });
}

/** Makes every store method fail during this test, and lists the ones that were called. */
function recordStoreCalls(t: TestContext): string[] {
  const calls: string[] = [];
  const store = LocalJsonStore.prototype;
  for (const [name, original] of Object.entries(Object.getOwnPropertyDescriptors(store))) {
    if (name === "constructor") continue;
    t.after(() => Object.defineProperty(store, name, original));
    Object.defineProperty(store, name, {
      ...original,
      value: async () => {
        calls.push(name);
        throw new Error(`store.${name}() was called`);
      },
    });
  }
  return calls;
}

test("the public routes exist and answer without sign-in", async () => {
  for (const publicRoute of PUBLIC_ROUTES) {
    const found = routes.find(({ route }) => route === publicRoute);
    assert.ok(found, `${publicRoute} was not found in ${API_DIR}`);
    for (const [method, handler] of await handlersOf(found.file)) {
      const response = await callWithoutToken(publicRoute, method, handler);
      assert.equal(response.status, 200, `${method} ${publicRoute}`);
    }
  }
});

test("a store call made by a route is noticed", async (t) => {
  const calls = recordStoreCalls(t);
  process.env.AUTH_REQUIRED = "false";
  t.after(() => {
    process.env.AUTH_REQUIRED = "true";
  });
  const overview = routes.find(({ route }) => route === "/api/overview");
  assert.ok(overview);
  const [[method, handler]] = await handlersOf(overview.file);
  await assert.rejects(callWithoutToken(overview.route, method, handler), /was called/);
  assert.deepEqual(calls, ["getOverviewStats"]);
});

for (const { route, file } of routes) {
  if (PUBLIC_ROUTES.includes(route)) continue;
  test(`${route} refuses every method without a token, before touching the store`, async (t) => {
    const calls = recordStoreCalls(t);
    for (const [method, handler] of await handlersOf(file)) {
      const response = await callWithoutToken(route, method, handler);
      assert.equal(response.status, 401, `${method} ${route}`);
    }
    assert.deepEqual(calls, []);
  });
}
