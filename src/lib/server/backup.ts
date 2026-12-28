import { BACKUP_VERSION } from "@/lib/backupFormat";
import type { BackupSource } from "./store";

/**
 * Writes a backup as JSON, piece by piece, with one record per line. The closing brace comes
 * last, so a file that was cut short is not valid JSON and can't pass for a complete backup.
 */
export async function* backupJson({ lists, ...summary }: BackupSource): AsyncGenerator<string> {
  yield JSON.stringify({ version: BACKUP_VERSION, ...summary }).slice(0, -1);
  for (const [name, pages] of Object.entries(lists)) {
    yield `,\n"${name}":[`;
    let separator = "\n";
    for await (const page of pages) {
      if (page.length === 0) continue;
      yield separator + page.map((record) => JSON.stringify(record)).join(",\n");
      separator = ",\n";
    }
    yield "]";
  }
  yield "}\n";
}
