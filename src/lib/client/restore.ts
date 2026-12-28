import { RESTORE_ORDER, type Backup, type BackupList, type BackupRecords } from "@/lib/backupFormat";
import { api } from "./api";

const MAX_RECORDS = 200;
const MAX_CHARACTERS = 1_000_000;

function* inParts<T>(records: T[]): Generator<T[]> {
  let part: T[] = [];
  let characters = 0;
  for (const record of records) {
    const size = JSON.stringify(record).length;
    if (part.length > 0 && (part.length === MAX_RECORDS || characters + size > MAX_CHARACTERS)) {
      yield part;
      part = [];
      characters = 0;
    }
    part.push(record);
    characters += size;
  }
  if (part.length > 0) yield part;
}

/**
 * Sends a backup to the server in small parts, because a whole one can exceed what Cloud Run
 * accepts. The server only adds what is missing, so running it again after a failure is safe.
 */
export async function restoreBackup(
  backup: Backup,
  onProgress: (share: number) => void,
): Promise<{ added: number; alreadyHere: number }> {
  const total = RESTORE_ORDER.reduce((sum, list) => sum + backup.lists[list].length, 0);
  let sent = 0;
  let added = 0;
  const restoreList = async <L extends BackupList>(list: L, records: BackupRecords[L][]) => {
    for (const part of inParts(records)) {
      added += (await api.restoreRecords(list, part)).restored;
      sent += part.length;
      onProgress(sent / total);
    }
  };
  for (const list of RESTORE_ORDER) await restoreList(list, backup.lists[list]);
  if (Object.keys(backup.preferences).length > 0) await api.restorePreferences(backup.preferences);
  return { added, alreadyHere: total - added };
}
