import { NextResponse } from "next/server";
import { verifyApiRequest } from "@/lib/server/auth";
import { backupJson } from "@/lib/server/backup";
import { logError } from "@/lib/server/log";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const caller = await verifyApiRequest(request);
  if (!caller.authorized) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const chunks = backupJson(await getStore().exportAllData());
  const encoder = new TextEncoder();
  // Streamed, because Cloud Run limits other responses to 32 MiB.
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const { value, done } = await chunks.next();
        if (done) controller.close();
        else controller.enqueue(encoder.encode(value));
      } catch (err) {
        // The 200 has already been sent; breaking off makes the browser report a failed download.
        logError("The backup export broke off", err);
        controller.error(err);
      }
    },
    async cancel() {
      await chunks.return(undefined);
    },
  });
  return new NextResponse(body, {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": 'attachment; filename="deskmath-export.json"',
    },
  });
}
