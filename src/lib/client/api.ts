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
import type { BackupList, BackupRecords, Preferences } from "@/lib/backupFormat";
import type {
  GameId,
  GameSessionRecord,
  GameStatsSummary,
  SaveGameSessionInput,
} from "@/lib/games/types";

let idTokenGetter: (() => Promise<string | null>) | null = null;

export function setAuthTokenGetter(getter: (() => Promise<string | null>) | null) {
  idTokenGetter = getter;
}

/** True while someone is signed in, which only happens on an instance that requires sign-in. */
export function hasAuthToken(): boolean {
  return idTokenGetter !== null;
}

export async function getAuthHeaders(): Promise<Record<string, string>> {
  if (!idTokenGetter) return {};
  const token = await idTokenGetter();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function request(url: string, init?: RequestInit): Promise<Response> {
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
      const isHtml = res.headers.get("Content-Type")?.includes("text/html");
      if (text && !isHtml) message = text;
    }
    throw new Error(message);
  }

  return res;
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  return (await (await request(url, init)).json()) as T;
}

export const api = {
  getAuthConfig: () => requestJson<PublicAuthConfig>("/api/auth/config"),
  getOverview: () => requestJson<OverviewStats>("/api/overview"),
  getWeaknessProfile: () => requestJson<WeaknessProfile>("/api/weakness-profile"),
  getSpacedDeck: () =>
    requestJson<{ cards: SpacedCard[] }>("/api/sr-deck"),
  saveSession: (payload: SaveSessionInput) =>
    requestJson<{ session: SessionRecord; attempts: AttemptRecord[] }>(
      "/api/sessions",
      {
        method: "POST",
        body: JSON.stringify(payload),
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
    return requestJson<{ attempts: AttemptRecord[] }>(`/api/attempts?${q.toString()}`);
  },
  updateAttempt: (id: string, patch: { reviewed?: boolean; note?: string | null }) =>
    requestJson<{ attempt: AttemptRecord }>(
      `/api/attempts/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        body: JSON.stringify(patch),
      },
    ),
  getCoachMessages: () =>
    requestJson<{ messages: CoachMessageRecord[] }>("/api/coach/messages"),
  clearCoachMessages: () =>
    requestJson<{ ok: boolean }>("/api/coach/messages", { method: "DELETE" }),
  askCoach: (body: { question: string; focusAttemptId?: string | null }) =>
    requestJson<{
      userMessage: CoachMessageRecord;
      assistantMessage: CoachMessageRecord;
    }>("/api/coach/ask", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  getSettings: () => requestJson<PublicSettings>("/api/settings"),
  updateSettings: (patch: {
    targetMs?: number;
    speechRate?: number;
    voiceName?: string;
    soundEnabled?: boolean;
    cloudTtsEnabled?: boolean;
    showTimingBar?: boolean;
    aiProvider?: CoachProvider;
    geminiPrimaryModel?: string;
    geminiLiteModel?: string;
    geminiApiKey?: string | null;
  }) =>
    requestJson<PublicSettings>("/api/settings", {
      method: "PUT",
      body: JSON.stringify(patch),
    }),
  testGeminiConnection: (body: { model: string; apiKey?: string }) =>
    requestJson<{ ok: boolean; message: string }>("/api/settings/test-ai", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  synthesizeCloudTts: (body: { text: string; rate: number }) =>
    requestJson<{
      available: boolean;
      mediaUrl?: string;
      audioBase64?: string;
      contentType?: string;
    }>("/api/tts", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  exportData: async () => (await request("/api/export")).blob(),
  restoreRecords: <L extends BackupList>(list: L, records: BackupRecords[L][]) =>
    requestJson<{ restored: number }>("/api/restore", {
      method: "POST",
      body: JSON.stringify({ list, records }),
    }),
  restorePreferences: (preferences: Preferences) =>
    requestJson<{ restored: number }>("/api/restore", {
      method: "POST",
      body: JSON.stringify({ preferences }),
    }),
  resetTrainingData: () =>
    requestJson<{ ok: boolean }>("/api/data", { method: "DELETE" }),
  getGameSessions: (params?: { gameId?: GameId; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.gameId) q.set("gameId", params.gameId);
    if (params?.limit !== undefined) q.set("limit", String(params.limit));
    const qs = q.toString();
    return requestJson<{
      summary: GameStatsSummary;
      sessions: GameSessionRecord[];
    }>(`/api/games/sessions${qs ? `?${qs}` : ""}`);
  },
  saveGameSession: (payload: SaveGameSessionInput) =>
    requestJson<{ session: GameSessionRecord; summary: GameStatsSummary }>(
      "/api/games/sessions",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    ),
};
