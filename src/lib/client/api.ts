import type {
  AttemptRecord,
  CoachMessageRecord,
  CoachProvider,
  Operation,
  OverviewStats,
  PublicAuthConfig,
  PublicSettings,
  SaveSessionInput,
  SessionRecord,
  SpacedCard,
  WeaknessProfile,
} from "@/lib/math";
import type {
  GameId,
  GameSessionRecord,
  GameStatsSummary,
  SaveGameSessionInput,
} from "@/lib/games/types";
import { offlineRepo, type SyncTransport } from "./offlineStore";

let idTokenGetter: (() => Promise<string | null>) | null = null;

export function setAuthTokenGetter(getter: (() => Promise<string | null>) | null) {
  idTokenGetter = getter;
}

export async function getAuthHeaders(): Promise<Record<string, string>> {
  if (!idTokenGetter) return {};
  const token = await idTokenGetter();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

class ApiHttpError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiHttpError";
    this.status = status;
  }
}

export function isBrowserOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

function isNetworkFailure(err: unknown): boolean {
  if (err instanceof ApiHttpError) return false;
  if (err instanceof TypeError) return true;
  if (err instanceof Error && err.name === "AbortError") return true;
  if (typeof DOMException !== "undefined" && err instanceof DOMException && err.name === "AbortError") {
    return true;
  }
  return false;
}

export interface OfflineSyncState {
  isOffline: boolean;
  pendingCount: number;
  syncing: boolean;
  lastSyncedAt: string | null;
  lastSyncError: string | null;
  swReady: boolean;
}

let syncState: OfflineSyncState = {
  isOffline: false,
  pendingCount: 0,
  syncing: false,
  lastSyncedAt: null,
  lastSyncError: null,
  swReady: false,
};

const listeners = new Set<(state: OfflineSyncState) => void>();
let onSyncedCallback: (() => void) | null = null;

function notifySyncListeners(): void {
  const snapshot = { ...syncState };
  for (const listener of listeners) {
    listener(snapshot);
  }
}

function patchSyncState(patch: Partial<OfflineSyncState>): void {
  syncState = { ...syncState, ...patch };
  notifySyncListeners();
}

async function refreshPendingCount(): Promise<number> {
  const pendingCount = await offlineRepo.getPendingCount();
  patchSyncState({ pendingCount });
  return pendingCount;
}

export function getOfflineSyncState(): OfflineSyncState {
  return { ...syncState };
}

export function subscribeOfflineSyncState(
  fn: (state: OfflineSyncState) => void,
): () => void {
  listeners.add(fn);
  fn({ ...syncState });
  return () => {
    listeners.delete(fn);
  };
}

export function setSwReady(ready: boolean): void {
  if (syncState.swReady === ready) return;
  patchSyncState({ swReady: ready });
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const authHeaders = await getAuthHeaders();
  const res = await fetch(url, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...authHeaders,
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    const text = await res.text();
    let message = `Request failed (${res.status})`;
    try {
      const parsed = JSON.parse(text) as { error?: string; message?: string };
      message = parsed.error ?? parsed.message ?? message;
    } catch {
      if (text) message = text;
    }
    throw new ApiHttpError(message, res.status);
  }

  return (await res.json()) as T;
}

const syncTransport: SyncTransport = {
  saveSession: (payload) =>
    requestJson<{ session: SessionRecord; attempts: AttemptRecord[] }>(
      "/api/sessions",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    ),
  saveGameSession: (payload) =>
    requestJson<{ session: GameSessionRecord; summary: GameStatsSummary }>(
      "/api/games/sessions",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    ),
  updateAttempt: (id, patch) =>
    requestJson<{ attempt: AttemptRecord }>(
      `/api/attempts/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: JSON.stringify(patch),
      },
    ),
  updateSettings: (patch) =>
    requestJson<PublicSettings>("/api/settings", {
      method: "PUT",
      body: JSON.stringify(patch),
    }),
};

export async function triggerOfflineSync(): Promise<void> {
  if (isBrowserOffline()) {
    patchSyncState({ isOffline: true });
    return;
  }
  const pending = await offlineRepo.getPendingCount();
  if (pending === 0) {
    patchSyncState({ pendingCount: 0, isOffline: false, lastSyncError: null });
    return;
  }
  if (syncState.syncing) return;

  patchSyncState({ syncing: true, lastSyncError: null });
  const result = await offlineRepo.flushQueue(syncTransport, isNetworkFailure);
  const nowOffline = result.pausedReason === "offline" || isBrowserOffline();
  patchSyncState({
    syncing: false,
    isOffline: nowOffline,
    pendingCount: result.remaining,
    lastSyncedAt: result.synced > 0 ? new Date().toISOString() : syncState.lastSyncedAt,
    lastSyncError:
      result.pausedReason === "auth" || result.pausedReason === "error"
        ? (result.errorMessage ?? "Sync paused")
        : null,
  });

  if (result.synced > 0 && onSyncedCallback) {
    onSyncedCallback();
  }
}

export function initializeOfflineLifecycle(onSynced: () => void): () => void {
  onSyncedCallback = onSynced;
  if (typeof window === "undefined") {
    return () => {
      onSyncedCallback = null;
    };
  }

  patchSyncState({ isOffline: isBrowserOffline() });

  void refreshPendingCount().then((count) => {
    if (count > 0 && !isBrowserOffline()) {
      void triggerOfflineSync();
    }
  });

  const handleOnline = () => {
    patchSyncState({ isOffline: false, lastSyncError: null });
    void triggerOfflineSync();
  };
  const handleOffline = () => {
    patchSyncState({ isOffline: true });
  };
  const handleVisibility = () => {
    if (document.visibilityState === "visible" && !isBrowserOffline()) {
      patchSyncState({ isOffline: false });
      void triggerOfflineSync();
    }
  };

  window.addEventListener("online", handleOnline);
  window.addEventListener("offline", handleOffline);
  document.addEventListener("visibilitychange", handleVisibility);

  return () => {
    if (onSyncedCallback === onSynced) {
      onSyncedCallback = null;
    }
    window.removeEventListener("online", handleOnline);
    window.removeEventListener("offline", handleOffline);
    document.removeEventListener("visibilitychange", handleVisibility);
  };
}

export async function recordAuthenticatedUser(email: string): Promise<void> {
  await offlineRepo.setLastAuthenticatedEmail(email);
}

export async function handleUserSignedOutCleanup(): Promise<void> {
  await offlineRepo.clearPrivateDataOnSignOut();
  patchSyncState({ pendingCount: 0, lastSyncError: null });
}

export async function exportOfflineBackupJson(): Promise<string> {
  const payload = await offlineRepo.buildExportPayload();
  return JSON.stringify(payload, null, 2);
}

async function withOfflineFallback<T>(
  onlineOp: () => Promise<T>,
  offlineOp: () => Promise<T>,
): Promise<T> {
  if (isBrowserOffline()) {
    patchSyncState({ isOffline: true });
    return offlineOp();
  }
  try {
    const res = await onlineOp();
    if (syncState.isOffline) {
      patchSyncState({ isOffline: false });
    }
    return res;
  } catch (err) {
    if (!isNetworkFailure(err)) {
      throw err;
    }
    patchSyncState({ isOffline: true });
    return offlineOp();
  }
}

export const api = {
  getAuthConfig: () =>
    withOfflineFallback(
      async () => {
        const cfg = await requestJson<PublicAuthConfig>("/api/auth/config");
        await offlineRepo.hydrateAuthConfig(cfg);
        return cfg;
      },
      async () => {
        const cached = await offlineRepo.getAuthConfig();
        return (
          cached ?? {
            authRequired: false,
            firebaseConfigured: false,
            firebase: null,
          }
        );
      },
    ),

  getOverview: () =>
    withOfflineFallback(
      async () => {
        const ov = await requestJson<OverviewStats>("/api/overview");
        await offlineRepo.hydrateOverview(ov);
        return (await offlineRepo.getPendingCount()) > 0
          ? offlineRepo.readOverview()
          : ov;
      },
      () => offlineRepo.readOverview(),
    ),

  getWeaknessProfile: () =>
    withOfflineFallback(
      async () => {
        const wk = await requestJson<WeaknessProfile>("/api/weakness-profile");
        await offlineRepo.hydrateWeakness(wk);
        return (await offlineRepo.getPendingCount()) > 0
          ? offlineRepo.readWeakness()
          : wk;
      },
      () => offlineRepo.readWeakness(),
    ),

  getSpacedDeck: () =>
    withOfflineFallback(
      async () => {
        const res = await requestJson<{
          cards: SpacedCard[];
          summary: {
            total: number;
            dueCount: number;
            learningCount: number;
            masteredCount: number;
            dueCards: SpacedCard[];
          };
        }>("/api/sr-deck");
        await offlineRepo.hydrateSpacedCards(res.cards);
        return (await offlineRepo.getPendingCount()) > 0
          ? offlineRepo.readSpacedDeck()
          : res;
      },
      () => offlineRepo.readSpacedDeck(),
    ),

  getSessions: (limit = 30) =>
    withOfflineFallback(
      async () => {
        const res = await requestJson<{ sessions: SessionRecord[] }>(
          `/api/sessions?limit=${encodeURIComponent(String(limit))}`,
        );
        await offlineRepo.hydrateSessions(res.sessions);
        return (await offlineRepo.getPendingCount()) > 0
          ? { sessions: await offlineRepo.readSessions(limit) }
          : res;
      },
      async () => ({ sessions: await offlineRepo.readSessions(limit) }),
    ),

  saveSession: (payload: SaveSessionInput) =>
    withOfflineFallback(
      async () => {
        const res = await syncTransport.saveSession(payload);
        await offlineRepo.hydrateSessions([res.session]);
        await offlineRepo.hydrateAttempts(res.attempts, "merge");
        return res;
      },
      async () => {
        const res = await offlineRepo.recordSessionOffline(payload);
        await refreshPendingCount();
        return res;
      },
    ),

  getAttempts: (params: {
    issueFilter?: "all" | "issues" | "wrong" | "skipped_timeout" | "slow";
    op?: Operation | "all";
    mode?: "all" | "visual" | "voice";
    sessionId?: string;
    limit?: number;
  }) => {
    const q = new URLSearchParams();
    if (params.issueFilter) q.set("issueFilter", params.issueFilter);
    if (params.op) q.set("op", params.op);
    if (params.mode) q.set("mode", params.mode);
    if (params.sessionId) q.set("sessionId", params.sessionId);
    if (params.limit) q.set("limit", String(params.limit));

    const isBroadSnapshot =
      !params.sessionId &&
      (params.issueFilter ?? "all") === "all" &&
      (params.op ?? "all") === "all" &&
      (params.mode ?? "all") === "all" &&
      (params.limit ?? 0) >= 200;

    return withOfflineFallback(
      async () => {
        const res = await requestJson<{ attempts: AttemptRecord[] }>(
          `/api/attempts?${q.toString()}`,
        );
        await offlineRepo.hydrateAttempts(
          res.attempts,
          isBroadSnapshot ? "replace_all" : "merge",
        );
        if ((await offlineRepo.getPendingCount()) > 0) {
          return { attempts: await offlineRepo.readAttempts(params) };
        }
        return res;
      },
      async () => ({ attempts: await offlineRepo.readAttempts(params) }),
    );
  },

  updateAttempt: (id: string, patch: { reviewed?: boolean; note?: string | null }) =>
    withOfflineFallback(
      async () => {
        const res = await syncTransport.updateAttempt(id, patch);
        await offlineRepo.hydrateAttempts([res.attempt], "merge");
        return res;
      },
      async () => {
        const res = await offlineRepo.recordAttemptUpdateOffline(id, patch);
        await refreshPendingCount();
        return res;
      },
    ),

  getCoachMessages: () =>
    withOfflineFallback(
      async () => {
        const res = await requestJson<{ messages: CoachMessageRecord[] }>(
          "/api/coach/messages",
        );
        await offlineRepo.hydrateCoachMessages(res.messages);
        return res;
      },
      async () => ({ messages: await offlineRepo.readCoachMessages() }),
    ),

  clearCoachMessages: () =>
    withOfflineFallback(
      async () => {
        const res = await requestJson<{ ok: boolean }>("/api/coach/messages", {
          method: "DELETE",
        });
        await offlineRepo.clearLocalCoachMessages();
        return res;
      },
      async () => {
        await offlineRepo.clearLocalCoachMessages();
        return { ok: true };
      },
    ),

  askCoach: (body: { question: string; focusAttemptId?: string | null }) =>
    withOfflineFallback(
      async () => {
        const res = await requestJson<{
          userMessage: CoachMessageRecord;
          assistantMessage: CoachMessageRecord;
        }>("/api/coach/ask", {
          method: "POST",
          body: JSON.stringify(body),
        });
        const existing = await offlineRepo.readCoachMessages();
        await offlineRepo.hydrateCoachMessages([
          ...existing,
          res.userMessage,
          res.assistantMessage,
        ]);
        return res;
      },
      () =>
        offlineRepo.recordCoachExchangeOffline(
          body.question,
          body.focusAttemptId ?? null,
        ),
    ),

  getSettings: () =>
    withOfflineFallback(
      async () => {
        const st = await requestJson<PublicSettings>("/api/settings");
        await offlineRepo.hydrateSettings(st);
        return (await offlineRepo.getPendingCount()) > 0
          ? offlineRepo.readSettings()
          : st;
      },
      () => offlineRepo.readSettings(),
    ),

  updateSettings: (patch: {
    targetMs?: number;
    speechRate?: number;
    voiceName?: string;
    soundEnabled?: boolean;
    cloudTtsEnabled?: boolean;
    aiProvider?: CoachProvider;
    geminiPrimaryModel?: string;
    geminiLiteModel?: string;
    geminiApiKey?: string | null;
  }) =>
    withOfflineFallback(
      async () => {
        const st = await requestJson<PublicSettings>("/api/settings", {
          method: "PUT",
          body: JSON.stringify(patch),
        });
        await offlineRepo.hydrateSettings(st);
        return st;
      },
      async () => {
        const st = await offlineRepo.recordSettingsOffline(patch);
        await refreshPendingCount();
        return st;
      },
    ),

  testGeminiConnection: (body: { model: string; apiKey?: string }) =>
    withOfflineFallback(
      () =>
        requestJson<{ ok: boolean; message: string }>("/api/settings/test-ai", {
          method: "POST",
          body: JSON.stringify(body),
        }),
      async () => ({
        ok: false,
        message: "Offline — connect to the internet to test Google Gemini.",
      }),
    ),

  synthesizeCloudTts: (body: { text: string; rate: number }) =>
    withOfflineFallback<{
      available: boolean;
      mediaUrl?: string;
      audioBase64?: string;
      contentType?: string;
    }>(
      () =>
        requestJson<{
          available: boolean;
          mediaUrl?: string;
          audioBase64?: string;
          contentType?: string;
        }>("/api/tts", {
          method: "POST",
          body: JSON.stringify(body),
        }),
      async () => ({ available: false }),
    ),

  resetTrainingData: async () => {
    if (isBrowserOffline()) {
      throw new Error("Connect to the internet to wipe server training history.");
    }
    const res = await requestJson<{ ok: boolean }>("/api/data", {
      method: "DELETE",
    });
    await offlineRepo.clearTrainingData();
    await refreshPendingCount();
    return res;
  },

  getGameSessions: (params?: { gameId?: GameId; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.gameId) q.set("gameId", params.gameId);
    if (params?.limit !== undefined) q.set("limit", String(params.limit));
    const qs = q.toString();
    return withOfflineFallback(
      async () => {
        const res = await requestJson<{
          summary: GameStatsSummary;
          sessions: GameSessionRecord[];
        }>(`/api/games/sessions${qs ? `?${qs}` : ""}`);
        await offlineRepo.hydrateGameSessions(res.summary, res.sessions);
        if ((await offlineRepo.getPendingCount()) > 0) {
          return offlineRepo.readGameSessions(params);
        }
        return res;
      },
      () => offlineRepo.readGameSessions(params),
    );
  },

  saveGameSession: (payload: SaveGameSessionInput) =>
    withOfflineFallback(
      async () => {
        const res = await syncTransport.saveGameSession(payload);
        await offlineRepo.hydrateGameSessions(res.summary, [res.session]);
        return res;
      },
      async () => {
        const res = await offlineRepo.recordGameSessionOffline(payload);
        await refreshPendingCount();
        return res;
      },
    ),
};
