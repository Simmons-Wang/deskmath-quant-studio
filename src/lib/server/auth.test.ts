import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { authorizeDecodedToken, getPublicAuthConfig, verifyApiRequest } from "./auth";

const FIREBASE_PROJECT = "demo-firebase-project";
const CLOUD_PROJECT = "demo-cloud-project";
const OWNER = "you@example.com";

// Local stand-in for Google's account lookup. In emulator mode the real Admin SDK
// accepts unsigned tokens but still checks their project, issuer and expiry.
const accountLookup = http.createServer((_req, res) => {
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ users: [{ localId: "uid-1" }] }));
});

before(async () => {
  await new Promise<void>((resolve) => accountLookup.listen(0, "127.0.0.1", resolve));
  const { port } = accountLookup.address() as AddressInfo;
  process.env.FIREBASE_AUTH_EMULATOR_HOST = `127.0.0.1:${port}`;
  process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID = FIREBASE_PROJECT;
  process.env.GOOGLE_CLOUD_PROJECT = CLOUD_PROJECT;
});

after(() => {
  accountLookup.closeAllConnections();
  accountLookup.close();
});

beforeEach(() => {
  process.env.AUTH_REQUIRED = "true";
  process.env.ALLOWED_EMAILS = OWNER;
});

function unsignedToken(claims: Record<string, unknown>, projectId = FIREBASE_PROJECT): string {
  const now = Math.floor(Date.now() / 1000);
  const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString("base64url");
  const payload = {
    iss: `https://securetoken.google.com/${projectId}`,
    aud: projectId,
    sub: "uid-1",
    iat: now - 60,
    auth_time: now - 60,
    exp: now + 3600,
    ...claims,
  };
  return `${encode({ alg: "none", typ: "JWT" })}.${encode(payload)}.`;
}

function requestWith(token?: string): Request {
  return new Request("http://localhost/api/overview", {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

test("sign-in off lets every request through as the default trader", async () => {
  process.env.AUTH_REQUIRED = "false";
  process.env.ALLOWED_EMAILS = "";
  assert.deepEqual(await verifyApiRequest(requestWith()), {
    authorized: true,
    status: 200,
    uid: "default-trader",
    email: null,
  });
});

test("AUTH_REQUIRED locks the app however it is capitalised", async () => {
  for (const value of ["True", "TRUE", " true "]) {
    process.env.AUTH_REQUIRED = value;
    assert.equal((await verifyApiRequest(requestWith())).status, 401, JSON.stringify(value));
    assert.equal(getPublicAuthConfig().authRequired, true, JSON.stringify(value));
  }
});

test("sign-in on asks for a token", async () => {
  const caller = await verifyApiRequest(requestWith());
  assert.equal(caller.authorized, false);
  assert.equal(caller.status, 401);
});

test("a verified, allowed Google account gets in", async () => {
  const token = unsignedToken({ email: "You@Example.com", email_verified: true });
  assert.deepEqual(await verifyApiRequest(requestWith(token)), {
    authorized: true,
    status: 200,
    uid: "uid-1",
    email: OWNER,
  });
});

test("an empty allowlist refuses everyone", async () => {
  process.env.ALLOWED_EMAILS = " , ";
  const token = unsignedToken({ email: OWNER, email_verified: true });
  const caller = await verifyApiRequest(requestWith(token));
  assert.equal(caller.authorized, false);
  assert.equal(caller.status, 403);
  assert.match(caller.error ?? "", /ALLOWED_EMAILS is empty/);
});

test("an unverified email cannot claim an allowed address", async () => {
  const token = unsignedToken({ email: OWNER, email_verified: false });
  const caller = await verifyApiRequest(requestWith(token));
  assert.equal(caller.authorized, false);
  assert.equal(caller.status, 403);
  assert.match(caller.error ?? "", /not verified/);
});

test("tokens are checked against the Firebase project the browser signs in to", async () => {
  process.env.NEXT_PUBLIC_FIREBASE_API_KEY = "demo-key";
  process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN = "demo-firebase-project.firebaseapp.com";
  assert.equal(getPublicAuthConfig().firebase?.projectId, FIREBASE_PROJECT);

  const token = unsignedToken({ email: OWNER, email_verified: true }, CLOUD_PROJECT);
  const caller = await verifyApiRequest(requestWith(token));
  assert.equal(caller.status, 401);
});

test("the decision needs a verified address on the allowlist", () => {
  const allowed = new Set([OWNER]);
  const status = (decoded: Parameters<typeof authorizeDecodedToken>[0]) =>
    authorizeDecodedToken(decoded, allowed).status;

  assert.equal(status({ uid: "u", email: OWNER, email_verified: true }), 200);
  assert.equal(status({ uid: "u", email: OWNER }), 403);
  assert.equal(status({ uid: "u", email: "other@example.com", email_verified: true }), 403);
  assert.equal(status({ uid: "u", email_verified: true }), 403);
});
