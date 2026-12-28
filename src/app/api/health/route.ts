import { NextResponse } from "next/server";
import { isAuthRequired } from "@/lib/server/auth";
import { logError } from "@/lib/server/log";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

// Firestore keeps retrying for a minute, longer than whoever is checking will wait.
const STORAGE_TIMEOUT_MS = 5000;

async function checkStorage(): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Storage did not answer within ${STORAGE_TIMEOUT_MS / 1000} seconds`)),
      STORAGE_TIMEOUT_MS,
    );
  });
  try {
    // race() also handles a rejection that arrives after the timeout.
    await Promise.race([getStore().checkHealth(), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

export async function GET() {
  let ok = true;
  try {
    await checkStorage();
  } catch (err) {
    ok = false;
    // Only in the log: this route is public.
    logError("Storage health check failed", err);
  }
  return NextResponse.json(
    {
      ok,
      service: "deskmath-quant-studio",
      // Not store.backend, because creating the store may be what failed.
      storageBackend: process.env.STORAGE_BACKEND === "gcp" ? "gcp" : "local",
      authRequired: isAuthRequired(),
      timestamp: new Date().toISOString(),
    },
    { status: ok ? 200 : 503 },
  );
}
