import { getApps, initializeApp, applicationDefault } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import type { PublicAuthConfig } from "@/lib/math";
import { logError } from "./log";

export interface VerifiedCaller {
  authorized: boolean;
  status: number;
  uid: string;
  email: string | null;
  error?: string;
}

export function isAuthRequired(): boolean {
  return process.env.AUTH_REQUIRED?.trim().toLowerCase() === "true";
}

// One lookup for both sides: the Admin SDK rejects tokens issued by any other project.
function getFirebaseProjectId(): string {
  return (
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ??
    process.env.GOOGLE_CLOUD_PROJECT ??
    process.env.GCP_PROJECT_ID ??
    ""
  );
}

export function getPublicAuthConfig(): PublicAuthConfig {
  const authRequired = isAuthRequired();
  const apiKey =
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? process.env.FIREBASE_API_KEY ?? "";
  const authDomain =
    process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN ??
    process.env.FIREBASE_AUTH_DOMAIN ??
    "";
  const projectId = getFirebaseProjectId();
  const appId =
    process.env.NEXT_PUBLIC_FIREBASE_APP_ID ?? process.env.FIREBASE_APP_ID ?? "";

  const firebaseConfigured = Boolean(apiKey && authDomain && projectId);

  return {
    authRequired,
    firebaseConfigured,
    firebase: firebaseConfigured
      ? {
          apiKey,
          authDomain,
          projectId,
          appId,
        }
      : null,
  };
}

function ensureFirebaseAdmin() {
  if (getApps().length === 0) {
    const projectId = getFirebaseProjectId();
    initializeApp(
      projectId
        ? { credential: applicationDefault(), projectId }
        : { credential: applicationDefault() },
    );
  }
  return getAuth();
}

function getAllowedEmails(): Set<string> {
  const raw = process.env.ALLOWED_EMAILS ?? "";
  const items = raw
    .split(",")
    .map((x) => x.trim().toLowerCase())
    .filter(Boolean);
  return new Set(items);
}

/** Decides who may use a locked instance. The token's signature must already be verified. */
export function authorizeDecodedToken(
  decoded: { uid: string; email?: string; email_verified?: boolean },
  allowlist: Set<string>,
): VerifiedCaller {
  const email = decoded.email?.toLowerCase() ?? null;
  const refuse = (error: string): VerifiedCaller => ({
    authorized: false,
    status: 403,
    uid: decoded.uid,
    email,
    error,
  });

  if (allowlist.size === 0) {
    return refuse(
      "ALLOWED_EMAILS is empty on this DeskMath instance, so nobody can sign in. Redeploy with your email address in ALLOWED_EMAILS.",
    );
  }
  if (!email || !allowlist.has(email)) {
    return refuse(
      "Your Google account is not in ALLOWED_EMAILS for this DeskMath instance.",
    );
  }
  // Anyone can sign up with someone else's address; only a verified one proves ownership.
  if (decoded.email_verified !== true) {
    return refuse("Your account's email address is not verified.");
  }
  return { authorized: true, status: 200, uid: decoded.uid, email };
}

/** Bad and expired tokens are routine. Any other failure means this server could not check one. */
function isBadToken(err: unknown): boolean {
  // The Admin SDK reads a malformed token without guarding, so these errors come from its content.
  if (err instanceof SyntaxError || err instanceof TypeError) return true;
  const { code, message } = err as { code?: string; message?: string };
  if (code === "auth/id-token-expired") return true;
  // Failing to download Google's public keys has this code too, but doesn't mention the token.
  return code === "auth/argument-error" && Boolean(message?.includes("ID token"));
}

export async function verifyApiRequest(request: Request): Promise<VerifiedCaller> {
  if (!isAuthRequired()) {
    return {
      authorized: true,
      status: 200,
      uid: "default-trader",
      email: null,
    };
  }

  const header = request.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return {
      authorized: false,
      status: 401,
      uid: "",
      email: null,
      error: "Authentication required. Please sign in with Google.",
    };
  }

  try {
    const adminAuth = ensureFirebaseAdmin();
    const decoded = await adminAuth.verifyIdToken(match[1]);
    return authorizeDecodedToken(decoded, getAllowedEmails());
  } catch (err) {
    if (!isBadToken(err)) {
      logError("Could not verify sign-in tokens", err, {}, [match[1]]);
    }
    return {
      authorized: false,
      status: 401,
      uid: "",
      email: null,
      error: "Invalid or expired Firebase ID token.",
    };
  }
}
