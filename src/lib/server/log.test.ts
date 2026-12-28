import { test, type TestContext } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { EventEmitter } from "node:events";
import https from "node:https";
import { Readable } from "node:stream";
import { NextRequest } from "next/server";
import { GET as getMedia } from "@/app/api/media/route";
import { verifyApiRequest } from "./auth";
import { logError } from "./log";
import { getStore } from "./store";

const GOOGLE_KEY = `AIza${"x".repeat(35)}`;
const GOOGLE_AUTH_KEY = `AQ.${"x".repeat(50)}`;
const ACCESS_TOKEN = `ya29.${"y".repeat(60)}`;
const EMAIL = "trader@example.com";
const PROJECT = "demo-firebase-project";

function captureLog(t: TestContext): string[] {
  const lines: string[] = [];
  t.mock.method(console, "error", (line: string) => {
    lines.push(line);
  });
  return lines;
}

function setEnv(t: TestContext, values: Record<string, string | undefined>) {
  const apply = (env: Record<string, string | undefined>) => {
    for (const [name, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  };
  const saved = Object.fromEntries(
    Object.keys(values).map((name) => [name, process.env[name]]),
  );
  t.after(() => apply(saved));
  apply(values);
}

test("an error becomes one JSON line in the form Cloud Logging reads", (t) => {
  const lines = captureLog(t);
  const cause = new Error("getaddrinfo ENOTFOUND example.com");

  logError("Lookup failed", new TypeError("fetch failed\nsecond line", { cause }), {
    model: "gemini-lite",
  });

  assert.equal(lines.length, 1);
  assert.doesNotMatch(lines[0], /\n/);
  assert.deepEqual(JSON.parse(lines[0]), {
    severity: "ERROR",
    message: "Lookup failed",
    context: { model: "gemini-lite" },
    error: {
      name: "TypeError",
      message: "fetch failed\nsecond line",
      cause: "getaddrinfo ENOTFOUND example.com",
    },
  });
});

test("something thrown that is not an Error is still logged", (t) => {
  const lines = captureLog(t);
  logError("Lookup failed", "socket closed");
  assert.deepEqual(JSON.parse(lines[0]).error, {
    name: "string",
    message: "socket closed",
  });
});

for (const [what, secret] of [
  ["a Google API key", GOOGLE_KEY],
  ["a newer Google API key", GOOGLE_AUTH_KEY],
  ["an access token", ACCESS_TOKEN],
  ["a bearer token of any shape", "Bearer abc123/+="],
  ["a sign-in token", "eyJhbGciOi.eyJlbWFpbCI6.c2lnbmF0dXJl"],
  ["an email address", EMAIL],
]) {
  test(`${what} is redacted from the message, the cause and the context`, (t) => {
    const lines = captureLog(t);
    logError(
      "Request failed",
      new Error(`before (${secret}) after`, { cause: new Error(`cause ${secret}`) }),
      { model: secret },
    );
    const entry = JSON.parse(lines[0]);
    assert.equal(entry.error.message, "before ([redacted]) after");
    assert.equal(entry.error.cause, "cause [redacted]");
    assert.equal(entry.context.model, "[redacted]");
  });
}

test("credentials in a request URL are redacted, and the rest of the URL is kept", (t) => {
  const lines = captureLog(t);
  logError("Request failed", new Error("GET https://x.example/v1?key=oddkey1&alt=sse failed"));
  assert.equal(
    JSON.parse(lines[0]).error.message,
    "GET https://x.example/v1?key=[redacted]&alt=sse failed",
  );
});

test("the configured key and private text are redacted whatever they look like", (t) => {
  setEnv(t, { GEMINI_API_KEY: " env.key(1)\n" });
  const lines = captureLog(t);
  const question = `${EMAIL} asks "why is 7 x 8 slow?"\nHelp`;

  logError(
    "Request failed",
    new Error(`env.key(1) and typed-key: ${JSON.stringify({ text: question })} ${question}`),
    {},
    ["typed-key", question, ""],
  );

  assert.equal(
    JSON.parse(lines[0]).error.message,
    '[redacted] and [redacted]: {"text":"[redacted]"} [redacted]',
  );
});

test("private text is redacted however often JSON has escaped it", (t) => {
  const lines = captureLog(t);
  const question = 'my boss said "you are slow"\nwhy?';
  let quoted = question;
  for (let depth = 0; depth < 3; depth += 1) {
    logError("Request failed", new Error(`Invalid payload: ${quoted}`), {}, [question]);
    quoted = JSON.stringify({ text: quoted });
  }
  for (const line of lines) assert.doesNotMatch(line, /my boss|you are slow|why\?/);
});

test("logging never throws, whatever failed", (t) => {
  const lines = captureLog(t);
  const hostile = {
    toString() {
      throw new Error("no text for you");
    },
  };
  logError("Request failed", hostile);
  assert.deepEqual(JSON.parse(lines[0]), { severity: "ERROR", message: "Request failed" });
});

test("a long message is cut only after it is redacted", (t) => {
  const lines = captureLog(t);
  // The key straddles the cut, so cutting first would leave half of it readable.
  logError("Request failed", new Error(`${"-".repeat(990)}typed-key-0123456789${"-".repeat(5000)}`), {}, [
    "typed-key-0123456789",
  ]);
  const { message } = JSON.parse(lines[0]).error;
  assert.equal(message.length, 1000);
  assert.doesNotMatch(message, /typed/);
});

test("a failed media read is logged, and the caller sees the same answer as before", async (t) => {
  setEnv(t, { AUTH_REQUIRED: undefined });
  const lines = captureLog(t);
  t.mock.method(getStore(), "readMedia", async () => {
    throw new Error(`${EMAIL} does not have storage.objects.get access`);
  });

  const response = await getMedia(
    new NextRequest("http://localhost/api/media?path=tts%2Fabc.mp3"),
  );

  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "Invalid media path" });
  assert.equal(lines.length, 1);
  const entry = JSON.parse(lines[0]);
  assert.equal(entry.severity, "ERROR");
  assert.equal(entry.error.message, "[redacted] does not have storage.objects.get access");
});

// These use the real Admin SDK. Only its download of Google's public keys is replaced.
const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const PUBLIC_KEYS = { "key-1": publicKey.export({ type: "spki", format: "pem" }) };

function requireSignIn(t: TestContext, publicKeys: object | null) {
  setEnv(t, {
    AUTH_REQUIRED: "true",
    ALLOWED_EMAILS: EMAIL,
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: PROJECT,
    FIREBASE_AUTH_EMULATOR_HOST: undefined,
  });
  type OnResponse = (response: Readable) => void;
  t.mock.method(https, "request", (_options: object, onResponse: OnResponse) => {
    const request = new EventEmitter();
    const answer = () => {
      if (!publicKeys) {
        const offline = new Error("getaddrinfo ENOTFOUND www.googleapis.com");
        request.emit("error", Object.assign(offline, { code: "ENOTFOUND" }));
        return;
      }
      const body = Readable.from([Buffer.from(JSON.stringify(publicKeys))]);
      const headers = { "content-type": "application/json" };
      onResponse(Object.assign(body, { statusCode: 200, headers }));
    };
    return Object.assign(request, { end: () => queueMicrotask(answer) });
  });
}

const HEADER = { alg: "RS256", typ: "JWT", kid: "key-1" };

function token(header: object, payload: unknown): string {
  const encode = (part: unknown) =>
    Buffer.from(typeof part === "string" ? part : JSON.stringify(part)).toString("base64url");
  const signed = `${encode(header)}.${encode(payload)}`;
  return `${signed}.${sign("sha256", Buffer.from(signed), privateKey).toString("base64url")}`;
}

function claims(overrides: object = {}) {
  const now = Math.floor(Date.now() / 1000);
  return {
    iss: `https://securetoken.google.com/${PROJECT}`,
    aud: PROJECT,
    sub: "uid-1",
    email: EMAIL,
    email_verified: true,
    iat: now - 7200,
    exp: now + 3600,
    ...overrides,
  };
}

function verify(bearer: string) {
  return verifyApiRequest(
    new Request("http://localhost/api/overview", {
      headers: { Authorization: `Bearer ${bearer}` },
    }),
  );
}

const REFUSED = {
  authorized: false,
  status: 401,
  uid: "",
  email: null,
  error: "Invalid or expired Firebase ID token.",
};

test("a good sign-in token is accepted and nothing is logged", async (t) => {
  requireSignIn(t, PUBLIC_KEYS);
  const lines = captureLog(t);
  assert.deepEqual(await verify(token(HEADER, claims())), {
    authorized: true,
    status: 200,
    uid: "uid-1",
    email: EMAIL,
  });
  assert.deepEqual(lines, []);
});

test("failing to download Google's public keys is logged as a server fault", async (t) => {
  requireSignIn(t, null);
  const lines = captureLog(t);
  const bearer = token(HEADER, claims());

  assert.deepEqual(await verify(bearer), REFUSED);

  assert.equal(lines.length, 1);
  const entry = JSON.parse(lines[0]);
  assert.equal(entry.severity, "ERROR");
  assert.match(entry.error.message, /ENOTFOUND www\.googleapis\.com/);
  assert.ok(!lines[0].includes(bearer) && !lines[0].includes(EMAIL));
});

for (const [what, bearer] of [
  ["expired", token(HEADER, claims({ exp: Math.floor(Date.now() / 1000) - 3600 }))],
  ["signature does not match", token(HEADER, claims()).replace(/[^.]+$/, "AAAA")],
  ["unknown key ID", token({ ...HEADER, kid: "key-2" }, claims())],
  ["no key ID", token({ alg: "RS256", typ: "JWT" }, claims())],
  ["another project", token(HEADER, claims({ aud: "another-project" }))],
  ["not a token", "abc"],
  ["payload is not JSON", token(HEADER, `${EMAIL} is not JSON`)],
  ["payload is null", token(HEADER, null)],
  ["old custom token", token({ alg: "HS256", typ: "JWT" }, { v: 0, d: EMAIL })],
]) {
  test(`a bad sign-in token is refused without an error log: ${what}`, async (t) => {
    requireSignIn(t, PUBLIC_KEYS);
    const lines = captureLog(t);
    assert.deepEqual(await verify(bearer), REFUSED);
    assert.deepEqual(lines, []);
  });
}
