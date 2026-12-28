import { api } from "./api";

/** Saves the backup using the sign-in token, which a plain link cannot send. */
export async function downloadExport(): Promise<void> {
  const url = URL.createObjectURL(await api.exportData());
  const link = document.createElement("a");
  link.href = url;
  link.download = "deskmath-export.json";
  link.click();
  // The browser reads the file after click() returns, so keep the URL alive for a while.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
