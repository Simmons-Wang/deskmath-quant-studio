import { NextResponse } from "next/server";
import {
  cleanPreferences,
  cleanRecord,
  isBackupList,
  MAX_RESTORE_RECORDS,
} from "@/lib/backupFormat";
import { verifyApiRequest } from "@/lib/server/auth";
import { getStore } from "@/lib/server/store";

export const dynamic = "force-dynamic";

/** Takes one small part of a backup: some records of one list, or the preferences. */
export async function POST(request: Request) {
  const caller = await verifyApiRequest(request);
  if (!caller.authorized) {
    return NextResponse.json({ error: caller.error }, { status: caller.status });
  }
  const refuse = (error: string) => NextResponse.json({ error }, { status: 400 });

  const body = (await request.json().catch(() => null)) as {
    list?: unknown;
    records?: unknown;
    preferences?: unknown;
  } | null;
  if (body?.preferences !== undefined) {
    await getStore().restorePreferences(cleanPreferences(body.preferences));
    return NextResponse.json({ restored: 0 });
  }

  const { list, records } = body ?? {};
  if (!isBackupList(list)) return refuse("Unknown list in the backup.");
  if (!Array.isArray(records) || records.length === 0 || records.length > MAX_RESTORE_RECORDS) {
    return refuse(`Send between 1 and ${MAX_RESTORE_RECORDS} records at a time.`);
  }
  const clean = records
    .map((record) => cleanRecord(list, record))
    .filter((record) => record !== null);
  if (clean.length < records.length) return refuse(`The backup holds damaged records in ${list}.`);

  return NextResponse.json({ restored: await getStore().restoreRecords(list, clean) });
}
