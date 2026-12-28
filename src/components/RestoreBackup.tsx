"use client";

import React, { useRef, useState } from "react";
import { Upload } from "lucide-react";
import { readBackup, type Backup, type BackupList } from "@/lib/backupFormat";
import { restoreBackup } from "@/lib/client/restore";

const LIST_LABELS: Record<BackupList, string> = {
  sessions: "drills",
  attempts: "questions",
  spacedCards: "review cards",
  gameSessions: "games",
  coachMessages: "coach messages",
};

function describe(backup: Backup): string {
  const lists = Object.keys(LIST_LABELS) as BackupList[];
  const contents = lists
    .map((list) => `${backup.lists[list].length.toLocaleString()} ${LIST_LABELS[list]}`)
    .join(", ");
  const made = backup.exportedAt ? new Date(backup.exportedAt) : null;
  const from =
    made && Number.isFinite(made.getTime())
      ? ` from ${made.toLocaleDateString(undefined, { dateStyle: "medium" })}`
      : "";
  return `Backup${from}: ${contents}.`;
}

interface RestoreBackupProps {
  onStart: () => void;
  onError: (what: string, err: unknown) => void;
  onRestored: (message: string) => void;
}

export function RestoreBackup({ onStart, onError, onRestored }: RestoreBackupProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [backup, setBackup] = useState<Backup | null>(null);
  const [progress, setProgress] = useState<number | null>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    onStart();
    setBackup(null);
    try {
      const chosen = readBackup(await file.text());
      if (Object.values(chosen.lists).every((records) => records.length === 0)) {
        throw new Error("It holds no training data.");
      }
      setBackup(chosen);
    } catch (err) {
      onError("Backup not opened", err);
    } finally {
      // Lets the same file be chosen again.
      input.value = "";
    }
  };

  const handleRestore = async () => {
    if (!backup || progress !== null) return;
    onStart();
    setProgress(0);
    try {
      const { added, alreadyHere } = await restoreBackup(backup, setProgress);
      setBackup(null);
      onRestored(
        `Backup restored: ${added.toLocaleString()} records added, ${alreadyHere.toLocaleString()} were already here.`,
      );
    } catch (err) {
      onError("Restore did not finish, but nothing is lost. Restore again to add the rest", err);
    } finally {
      setProgress(null);
    }
  };

  return (
    <div className="stack-md">
      <div className="flat-row-inline">
        <p className="hint">
          Restoring adds what is missing here. It never deletes or replaces your
          drills, notes or settings.
        </p>
        <button
          type="button"
          className="btn btn-sm"
          aria-disabled={progress !== null ? "true" : undefined}
          onClick={() => {
            if (progress === null) inputRef.current?.click();
          }}
        >
          <Upload size={14} aria-hidden="true" /> Restore from Backup
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="application/json,.json"
          hidden
          aria-label="Backup file"
          onChange={(e) => void handleFile(e)}
        />
      </div>

      {backup && (
        <div className="stack-md" role="group" aria-label="Chosen backup">
          <p>{describe(backup)}</p>
          {backup.unreadable > 0 && (
            <p className="hint">
              {backup.unreadable.toLocaleString()} damaged records will be left out.
            </p>
          )}
          <div className="badge-row">
            <button
              type="button"
              className="btn btn-sm btn-primary"
              autoFocus
              aria-disabled={progress !== null ? "true" : undefined}
              onClick={() => void handleRestore()}
            >
              {progress === null ? "Restore" : `Restoring… ${Math.round(progress * 100)}%`}
            </button>
            {progress === null && (
              <button type="button" className="btn btn-sm" onClick={() => setBackup(null)}>
                Cancel
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
