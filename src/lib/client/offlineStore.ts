import { buildBuiltinCoachReply } from "@/lib/builtinCoach";
import {
  computeGameStatsSummary,
  normalizeGameSession,
  type GameId,
  type GameSessionRecord,
  type GameStatsSummary,
  type SaveGameSessionInput,
} from "@/lib/games/types";
import type {
  AttemptRecord,
  CoachMessageRecord,
  OverviewStats,
  PublicAuthConfig,
  PublicSettings,
  SaveSessionInput,
  SessionRecord,
  SpacedCard,
  WeaknessProfile,
} from "@/lib/math";
import {
  applyPublicSettingsPatch,
  applySpacedDeckUpdates,
  buildSessionAndAttempts,
  computeOverview,
  computeWeakness,
  createUuid,
  filterAttemptList,
  summarizeSpacedDeck,
  type AttemptQueryFilters,
  type SettingsPatch,
} from "@/lib/telemetry";

const DB_NAME = "deskmath-offline-v1";
const DB_VERSION = 1;
const STORE_NAME = "kv";
const SNAPSHOT_KEY = "snapshot";
const QUEUE_KEY = "queue";

const MAX_SESSIONS = 200;
const MAX_ATTEMPTS = 2500;
const MAX_SPACED_CARDS = 250;
const MAX_GAME_SESSIONS = 300;
const MAX_COACH_MESSAGES = 120;

export interface KvBackend {
  get<T>(key: string): Promise<T | null>;
  set<T>(key: string, value: T): Promise<void>;
  del(key: string): Promise<void>;
}

/** In-memory KV backend for Node tests and non-IDB environments. */
export class MemoryKvBackend implements KvBackend {
  private readonly map = new Map<string, unknown>();

  async get<T>(key: string): Promise<T | null> {
    if (!this.map.has(key)) return null;
    return structuredClone(this.map.get(key) as T);
  }

  async set<T>(key: string, value: T): Promise<void> {
    this.map.set(key, structuredClone(value));
  }

  async del(key: string): Promise<void> {
    this.map.delete(key);
  }
}

/** Browser IndexedDB KV backend with automatic fallback to in-memory storage. */
export class IndexedDbKvBackend implements KvBackend {
  private dbPromise: Promise<IDBDatabase> | null = null;
  private readonly fallback = new MemoryKvBackend();

  private openDb(): Promise<IDBDatabase> {
    if (typeof indexedDB === "undefined") {
      return Promise.reject(new Error("IndexedDB unavailable"));
    }
    if (!this.dbPromise) {
      this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_NAME)) {
            db.createObjectStore(STORE_NAME);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
      }).catch((err) => {
        this.dbPromise = null;
        throw err;
      });
    }
    return this.dbPromise;
  }

  async get<T>(key: string): Promise<T | null> {
    try {
      const db = await this.openDb();
      return await new Promise<T | null>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readonly");
        const store = tx.objectStore(STORE_NAME);
        const req = store.get(key);
        req.onsuccess = () => resolve((req.result as T | undefined) ?? null);
        req.onerror = () => reject(req.error ?? new Error("IndexedDB read failed"));
      });
    } catch {
      return this.fallback.get<T>(key);
    }
  }

  async set<T>(key: string, value: T): Promise<void> {
    try {
      const db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        store.put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("IndexedDB write failed"));
      });
    } catch {
      await this.fallback.set(key, value);
    }
  }

  async del(key: string): Promise<void> {
    try {
      const db = await this.openDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, "readwrite");
        const store = tx.objectStore(STORE_NAME);
        store.delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error("IndexedDB delete failed"));
      });
    } catch {
      await this.fallback.del(key);
    }
  }
}

export interface OfflineSnapshot {
  version: 1;
  updatedAt: string;
  authConfig: PublicAuthConfig | null;
  lastAuthenticatedEmail: string | null;
  settings: PublicSettings;
  sessions: SessionRecord[];
  attempts: AttemptRecord[];
  spacedCards: SpacedCard[];
  gameSessions: GameSessionRecord[];
  coachMessages: CoachMessageRecord[];
  serverOverview: OverviewStats | null;
  serverWeakness: WeaknessProfile | null;
  serverGameSummary: GameStatsSummary | null;
}

export type OfflineMutation =
  | {
      kind: "saveSession";
      id: string;
      createdAt: string;
      localSessionId: string;
      localAttemptIds: string[];
      payload: SaveSessionInput;
    }
  | {
      kind: "saveGameSession";
      id: string;
      createdAt: string;
      localGameSessionId: string;
      payload: SaveGameSessionInput;
    }
  | {
      kind: "updateAttempt";
      id: string;
      createdAt: string;
      attemptId: string;
      patch: { reviewed?: boolean; note?: string | null };
    }
  | {
      kind: "updateSettings";
      id: string;
      createdAt: string;
      patch: Omit<SettingsPatch, "geminiApiKey">;
    };

export interface SyncTransport {
  saveSession(
    payload: SaveSessionInput,
  ): Promise<{ session: SessionRecord; attempts: AttemptRecord[] }>;
  saveGameSession(
    payload: SaveGameSessionInput,
  ): Promise<{ session: GameSessionRecord; summary: GameStatsSummary }>;
  updateAttempt(
    id: string,
    patch: { reviewed?: boolean; note?: string | null },
  ): Promise<{ attempt: AttemptRecord }>;
  updateSettings(
    patch: Omit<SettingsPatch, "geminiApiKey">,
  ): Promise<PublicSettings>;
}

export interface FlushResult {
  synced: number;
  remaining: number;
  pausedReason: "none" | "offline" | "auth" | "error";
  errorMessage?: string;
}

export function createDefaultPublicSettings(): PublicSettings {
  return {
    targetMs: 3500,
    speechRate: 1.25,
    voiceName: "",
    soundEnabled: true,
    cloudTtsEnabled: false,
    aiProvider: "builtin",
    geminiPrimaryModel: "gemini-2.5-flash",
    geminiLiteModel: "gemini-2.5-flash-lite",
    hasApiKey: false,
    maskedApiKey: null,
    storageBackend: "local",
  };
}

function createEmptySnapshot(): OfflineSnapshot {
  return {
    version: 1,
    updatedAt: new Date(0).toISOString(),
    authConfig: null,
    lastAuthenticatedEmail: null,
    settings: createDefaultPublicSettings(),
    sessions: [],
    attempts: [],
    spacedCards: [],
    gameSessions: [],
    coachMessages: [],
    serverOverview: null,
    serverWeakness: null,
    serverGameSummary: null,
  };
}

function sortUniqueByIdDesc<T extends { id: string; createdAt: string }>(
  items: T[],
  cap: number,
): T[] {
  const seen = new Map<string, T>();
  for (const item of items) {
    if (!seen.has(item.id)) {
      seen.set(item.id, item);
    }
  }
  return Array.from(seen.values())
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, cap);
}

function isHttpStatusError(err: unknown): err is Error & { status: number } {
  return (
    err instanceof Error &&
    "status" in err &&
    typeof (err as { status: unknown }).status === "number"
  );
}

/** Persistent client-side store and offline mutation queue backed by KvBackend. */
export class OfflineRepository {
  private readonly kv: KvBackend;
  private writeChain: Promise<void> = Promise.resolve();
  private flushInFlight: Promise<FlushResult> | null = null;

  constructor(kv: KvBackend = new IndexedDbKvBackend()) {
    this.kv = kv;
  }

  private async readSnapshot(): Promise<OfflineSnapshot> {
    const raw = await this.kv.get<Partial<OfflineSnapshot>>(SNAPSHOT_KEY);
    const base = createEmptySnapshot();
    if (!raw) return base;
    return {
      ...base,
      ...raw,
      settings: { ...base.settings, ...(raw.settings ?? {}) },
      sessions: raw.sessions ?? [],
      attempts: raw.attempts ?? [],
      spacedCards: raw.spacedCards ?? [],
      gameSessions: raw.gameSessions ?? [],
      coachMessages: raw.coachMessages ?? [],
    };
  }

  private async readQueue(): Promise<OfflineMutation[]> {
    const raw = await this.kv.get<OfflineMutation[]>(QUEUE_KEY);
    return Array.isArray(raw) ? raw : [];
  }

  private runSerialized<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.writeChain.then(fn, fn);
    this.writeChain = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  private async writeSnapshot(snapshot: OfflineSnapshot): Promise<void> {
    snapshot.updatedAt = new Date().toISOString();
    await this.kv.set(SNAPSHOT_KEY, snapshot);
  }

  async getPendingCount(): Promise<number> {
    const queue = await this.readQueue();
    return queue.length;
  }

  async getAuthConfig(): Promise<PublicAuthConfig | null> {
    const snap = await this.readSnapshot();
    return snap.authConfig;
  }

  async hydrateAuthConfig(cfg: PublicAuthConfig): Promise<void> {
    await this.runSerialized(async () => {
      const snap = await this.readSnapshot();
      snap.authConfig = cfg;
      await this.writeSnapshot(snap);
    });
  }

  async getLastAuthenticatedEmail(): Promise<string | null> {
    const snap = await this.readSnapshot();
    return snap.lastAuthenticatedEmail;
  }

  async setLastAuthenticatedEmail(email: string | null): Promise<void> {
    await this.runSerialized(async () => {
      const snap = await this.readSnapshot();
      snap.lastAuthenticatedEmail = email ? email.trim() || null : null;
      await this.writeSnapshot(snap);
    });
  }

  async readSettings(): Promise<PublicSettings> {
    const snap = await this.readSnapshot();
    return snap.settings;
  }

  async hydrateSettings(settings: PublicSettings): Promise<void> {
    await this.runSerialized(async () => {
      const [snap, queue] = await Promise.all([
        this.readSnapshot(),
        this.readQueue(),
      ]);
      let merged = { ...settings };
      for (const m of queue) {
        if (m.kind === "updateSettings") {
          merged = applyPublicSettingsPatch(merged, m.patch);
        }
      }
      snap.settings = merged;
      await this.writeSnapshot(snap);
    });
  }

  async readOverview(): Promise<OverviewStats> {
    const snap = await this.readSnapshot();
    if (
      snap.sessions.length === 0 &&
      snap.attempts.length === 0 &&
      snap.serverOverview
    ) {
      return snap.serverOverview;
    }
    return computeOverview(snap.sessions, snap.attempts, snap.spacedCards);
  }

  async hydrateOverview(overview: OverviewStats): Promise<void> {
    await this.runSerialized(async () => {
      const [snap, queue] = await Promise.all([
        this.readSnapshot(),
        this.readQueue(),
      ]);
      snap.serverOverview = overview;
      const queuedSessionIds = new Set(
        queue
          .filter((m): m is Extract<OfflineMutation, { kind: "saveSession" }> => m.kind === "saveSession")
          .map((m) => m.localSessionId),
      );
      const localUnsynced = snap.sessions.filter((s) => queuedSessionIds.has(s.id));
      snap.sessions = sortUniqueByIdDesc(
        [...localUnsynced, ...overview.recentSessions, ...snap.sessions],
        MAX_SESSIONS,
      );
      await this.writeSnapshot(snap);
    });
  }

  async readWeakness(): Promise<WeaknessProfile> {
    const snap = await this.readSnapshot();
    if (
      snap.sessions.length === 0 &&
      snap.attempts.length === 0 &&
      snap.serverWeakness
    ) {
      return snap.serverWeakness;
    }
    const ov = await this.readOverview();
    return computeWeakness(ov, snap.settings);
  }

  async hydrateWeakness(weakness: WeaknessProfile): Promise<void> {
    await this.runSerialized(async () => {
      const snap = await this.readSnapshot();
      snap.serverWeakness = weakness;
      await this.writeSnapshot(snap);
    });
  }

  async readSpacedDeck() {
    const snap = await this.readSnapshot();
    const cards = [...snap.spacedCards].sort((a, b) =>
      a.dueAt.localeCompare(b.dueAt),
    );
    return {
      cards,
      summary: summarizeSpacedDeck(cards),
    };
  }

  async hydrateSpacedCards(cards: SpacedCard[]): Promise<void> {
    await this.runSerialized(async () => {
      const [snap, queue] = await Promise.all([
        this.readSnapshot(),
        this.readQueue(),
      ]);
      const queuedAttemptIds = new Set(
        queue
          .filter((m): m is Extract<OfflineMutation, { kind: "saveSession" }> => m.kind === "saveSession")
          .flatMap((m) => m.localAttemptIds),
      );
      const unsyncedAttempts = snap.attempts.filter((a) =>
        queuedAttemptIds.has(a.id),
      );
      const { nextCards } = applySpacedDeckUpdates(cards, unsyncedAttempts);
      snap.spacedCards = nextCards.slice(0, MAX_SPACED_CARDS);
      await this.writeSnapshot(snap);
    });
  }

  async readSessions(limit = 30): Promise<SessionRecord[]> {
    const snap = await this.readSnapshot();
    return [...snap.sessions]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }

  async hydrateSessions(sessions: SessionRecord[]): Promise<void> {
    await this.runSerialized(async () => {
      const [snap, queue] = await Promise.all([
        this.readSnapshot(),
        this.readQueue(),
      ]);
      const queuedSessionIds = new Set(
        queue
          .filter((m): m is Extract<OfflineMutation, { kind: "saveSession" }> => m.kind === "saveSession")
          .map((m) => m.localSessionId),
      );
      const localUnsynced = snap.sessions.filter((s) => queuedSessionIds.has(s.id));
      snap.sessions = sortUniqueByIdDesc(
        [...localUnsynced, ...sessions],
        MAX_SESSIONS,
      );
      await this.writeSnapshot(snap);
    });
  }

  async readAttempts(filters: AttemptQueryFilters): Promise<AttemptRecord[]> {
    const snap = await this.readSnapshot();
    return filterAttemptList(snap.attempts, filters);
  }

  async hydrateAttempts(
    attempts: AttemptRecord[],
    mode: "replace_all" | "merge" = "merge",
  ): Promise<void> {
    await this.runSerialized(async () => {
      const [snap, queue] = await Promise.all([
        this.readSnapshot(),
        this.readQueue(),
      ]);
      const queuedAttemptIds = new Set(
        queue
          .filter((m): m is Extract<OfflineMutation, { kind: "saveSession" }> => m.kind === "saveSession")
          .flatMap((m) => m.localAttemptIds),
      );
      const localUnsynced = snap.attempts.filter((a) =>
        queuedAttemptIds.has(a.id),
      );
      const baseList =
        mode === "replace_all"
          ? [...localUnsynced, ...attempts]
          : [...localUnsynced, ...attempts, ...snap.attempts];

      const deduped = new Map<string, AttemptRecord>();
      for (const att of baseList) {
        if (!deduped.has(att.id)) {
          deduped.set(att.id, att);
        }
      }
      // Preserve any queued offline attempt edits (reviewed/note)
      for (const m of queue) {
        if (m.kind === "updateAttempt") {
          const cur = deduped.get(m.attemptId);
          if (cur) {
            deduped.set(m.attemptId, {
              ...cur,
              reviewed:
                m.patch.reviewed !== undefined ? m.patch.reviewed : cur.reviewed,
              note: m.patch.note !== undefined ? m.patch.note : cur.note,
            });
          }
        }
      }
      snap.attempts = Array.from(deduped.values())
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.seq - a.seq)
        .slice(0, MAX_ATTEMPTS);
      await this.writeSnapshot(snap);
    });
  }

  async readGameSessions(params?: {
    gameId?: GameId;
    limit?: number;
  }): Promise<{ summary: GameStatsSummary; sessions: GameSessionRecord[] }> {
    const snap = await this.readSnapshot();
    const limit = params?.limit ?? 30;
    if (snap.gameSessions.length === 0 && snap.serverGameSummary) {
      return {
        summary: snap.serverGameSummary,
        sessions: snap.serverGameSummary.recentSessions.slice(0, limit),
      };
    }
    const summary = computeGameStatsSummary(snap.gameSessions, 20);
    const filtered = params?.gameId
      ? snap.gameSessions.filter((s) => s.gameId === params.gameId)
      : snap.gameSessions;
    return {
      summary,
      sessions: [...filtered]
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit),
    };
  }

  async hydrateGameSessions(
    summary: GameStatsSummary,
    sessions: GameSessionRecord[],
  ): Promise<void> {
    await this.runSerialized(async () => {
      const [snap, queue] = await Promise.all([
        this.readSnapshot(),
        this.readQueue(),
      ]);
      snap.serverGameSummary = summary;
      const queuedIds = new Set(
        queue
          .filter((m): m is Extract<OfflineMutation, { kind: "saveGameSession" }> => m.kind === "saveGameSession")
          .map((m) => m.localGameSessionId),
      );
      const localUnsynced = snap.gameSessions.filter((s) => queuedIds.has(s.id));
      snap.gameSessions = sortUniqueByIdDesc(
        [...localUnsynced, ...sessions, ...snap.gameSessions],
        MAX_GAME_SESSIONS,
      );
      await this.writeSnapshot(snap);
    });
  }

  async readCoachMessages(): Promise<CoachMessageRecord[]> {
    const snap = await this.readSnapshot();
    return [...snap.coachMessages].sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt),
    );
  }

  async hydrateCoachMessages(messages: CoachMessageRecord[]): Promise<void> {
    await this.runSerialized(async () => {
      const snap = await this.readSnapshot();
      snap.coachMessages = [...messages]
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .slice(-MAX_COACH_MESSAGES);
      await this.writeSnapshot(snap);
    });
  }

  async recordSessionOffline(
    payload: SaveSessionInput,
  ): Promise<{ session: SessionRecord; attempts: AttemptRecord[] }> {
    return this.runSerialized(async () => {
      const [snap, queue] = await Promise.all([
        this.readSnapshot(),
        this.readQueue(),
      ]);
      const built = buildSessionAndAttempts(payload);
      snap.sessions = sortUniqueByIdDesc(
        [built.session, ...snap.sessions],
        MAX_SESSIONS,
      );
      snap.attempts = [...built.attempts, ...snap.attempts].slice(0, MAX_ATTEMPTS);
      const { nextCards } = applySpacedDeckUpdates(
        snap.spacedCards,
        built.attempts,
      );
      snap.spacedCards = nextCards.slice(0, MAX_SPACED_CARDS);

      queue.push({
        kind: "saveSession",
        id: createUuid(),
        createdAt: built.session.createdAt,
        localSessionId: built.session.id,
        localAttemptIds: built.attempts.map((a) => a.id),
        payload,
      });

      await this.writeSnapshot(snap);
      await this.kv.set(QUEUE_KEY, queue);
      return built;
    });
  }

  async recordGameSessionOffline(
    payload: SaveGameSessionInput,
  ): Promise<{ session: GameSessionRecord; summary: GameStatsSummary }> {
    return this.runSerialized(async () => {
      const [snap, queue] = await Promise.all([
        this.readSnapshot(),
        this.readQueue(),
      ]);
      const session = normalizeGameSession(payload, createUuid());
      snap.gameSessions = sortUniqueByIdDesc(
        [session, ...snap.gameSessions],
        MAX_GAME_SESSIONS,
      );
      const summary = computeGameStatsSummary(snap.gameSessions, 20);
      snap.serverGameSummary = summary;

      queue.push({
        kind: "saveGameSession",
        id: createUuid(),
        createdAt: session.createdAt,
        localGameSessionId: session.id,
        payload,
      });

      await this.writeSnapshot(snap);
      await this.kv.set(QUEUE_KEY, queue);
      return { session, summary };
    });
  }

  async recordAttemptUpdateOffline(
    id: string,
    patch: { reviewed?: boolean; note?: string | null },
  ): Promise<{ attempt: AttemptRecord }> {
    return this.runSerialized(async () => {
      const [snap, queue] = await Promise.all([
        this.readSnapshot(),
        this.readQueue(),
      ]);
      const idx = snap.attempts.findIndex((a) => a.id === id);
      if (idx < 0) {
        throw new Error("Attempt not found in offline cache.");
      }
      const cur = snap.attempts[idx];
      const updated: AttemptRecord = {
        ...cur,
        reviewed: patch.reviewed !== undefined ? patch.reviewed : cur.reviewed,
        note: patch.note !== undefined ? patch.note : cur.note,
      };
      snap.attempts[idx] = updated;

      queue.push({
        kind: "updateAttempt",
        id: createUuid(),
        createdAt: new Date().toISOString(),
        attemptId: id,
        patch,
      });

      await this.writeSnapshot(snap);
      await this.kv.set(QUEUE_KEY, queue);
      return { attempt: updated };
    });
  }

  async recordSettingsOffline(patch: SettingsPatch): Promise<PublicSettings> {
    if (patch.geminiApiKey !== undefined) {
      throw new Error(
        "Connect to the internet to update or clear your Gemini API key.",
      );
    }
    return this.runSerialized(async () => {
      const [snap, queue] = await Promise.all([
        this.readSnapshot(),
        this.readQueue(),
      ]);
      const safePatch: Omit<SettingsPatch, "geminiApiKey"> = {
        ...(patch.targetMs !== undefined ? { targetMs: patch.targetMs } : {}),
        ...(patch.speechRate !== undefined ? { speechRate: patch.speechRate } : {}),
        ...(patch.voiceName !== undefined ? { voiceName: patch.voiceName } : {}),
        ...(patch.soundEnabled !== undefined ? { soundEnabled: patch.soundEnabled } : {}),
        ...(patch.cloudTtsEnabled !== undefined
          ? { cloudTtsEnabled: patch.cloudTtsEnabled }
          : {}),
        ...(patch.aiProvider !== undefined ? { aiProvider: patch.aiProvider } : {}),
        ...(patch.geminiPrimaryModel !== undefined
          ? { geminiPrimaryModel: patch.geminiPrimaryModel }
          : {}),
        ...(patch.geminiLiteModel !== undefined
          ? { geminiLiteModel: patch.geminiLiteModel }
          : {}),
      };

      snap.settings = applyPublicSettingsPatch(snap.settings, safePatch);

      // Coalesce pending settings updates so only the latest patch syncs.
      const existingIdx = queue.findIndex((m) => m.kind === "updateSettings");
      if (existingIdx >= 0) {
        const existing = queue[existingIdx] as Extract<
          OfflineMutation,
          { kind: "updateSettings" }
        >;
        queue[existingIdx] = {
          ...existing,
          createdAt: new Date().toISOString(),
          patch: { ...existing.patch, ...safePatch },
        };
      } else {
        queue.push({
          kind: "updateSettings",
          id: createUuid(),
          createdAt: new Date().toISOString(),
          patch: safePatch,
        });
      }

      await this.writeSnapshot(snap);
      await this.kv.set(QUEUE_KEY, queue);
      return snap.settings;
    });
  }

  async recordCoachExchangeOffline(
    question: string,
    focusAttemptId?: string | null,
  ): Promise<{
    userMessage: CoachMessageRecord;
    assistantMessage: CoachMessageRecord;
  }> {
    return this.runSerialized(async () => {
      const snap = await this.readSnapshot();
      const overview =
        snap.sessions.length === 0 &&
        snap.attempts.length === 0 &&
        snap.serverOverview
          ? snap.serverOverview
          : computeOverview(snap.sessions, snap.attempts, snap.spacedCards);
      const weakness = computeWeakness(overview, snap.settings);
      const recentIssues = filterAttemptList(snap.attempts, {
        issueFilter: "issues",
        limit: 10,
      });
      const focusAttempt = focusAttemptId
        ? (snap.attempts.find((a) => a.id === focusAttemptId) ?? null)
        : null;

      const reply = buildBuiltinCoachReply(
        question,
        overview,
        weakness,
        recentIssues,
        focusAttempt,
      );

      const now = Date.now();
      const userMessage: CoachMessageRecord = {
        id: createUuid(),
        createdAt: new Date(now).toISOString(),
        role: "user",
        content: question,
        focusAttemptId: focusAttemptId ?? null,
        provider: "builtin",
        modelUsed: null,
        recommendedDrill: null,
      };
      const assistantMessage: CoachMessageRecord = {
        id: createUuid(),
        createdAt: new Date(now + 1).toISOString(),
        role: "assistant",
        content: reply.content,
        focusAttemptId: focusAttemptId ?? null,
        provider: "builtin",
        modelUsed: "deterministic-quant-engine (offline)",
        recommendedDrill: reply.recommendedDrill,
      };

      snap.coachMessages = [
        ...snap.coachMessages,
        userMessage,
        assistantMessage,
      ].slice(-MAX_COACH_MESSAGES);
      await this.writeSnapshot(snap);
      return { userMessage, assistantMessage };
    });
  }

  async clearLocalCoachMessages(): Promise<void> {
    await this.runSerialized(async () => {
      const snap = await this.readSnapshot();
      snap.coachMessages = [];
      await this.writeSnapshot(snap);
    });
  }

  async clearTrainingData(): Promise<void> {
    await this.runSerialized(async () => {
      const snap = await this.readSnapshot();
      snap.sessions = [];
      snap.attempts = [];
      snap.spacedCards = [];
      snap.gameSessions = [];
      snap.coachMessages = [];
      snap.serverOverview = null;
      snap.serverWeakness = null;
      snap.serverGameSummary = null;
      await this.writeSnapshot(snap);
      await this.kv.set(QUEUE_KEY, []);
    });
  }

  async clearPrivateDataOnSignOut(): Promise<void> {
    await this.runSerialized(async () => {
      const snap = await this.readSnapshot();
      const authConfig = snap.authConfig;
      const fresh = createEmptySnapshot();
      fresh.authConfig = authConfig;
      await this.writeSnapshot(fresh);
      await this.kv.set(QUEUE_KEY, []);
    });
  }

  async buildExportPayload(): Promise<{
    exportedAt: string;
    offlineExport: true;
    pendingSyncCount: number;
    settings: PublicSettings;
    overview: OverviewStats;
    sessions: SessionRecord[];
    attempts: AttemptRecord[];
    gameSessions: GameSessionRecord[];
  }> {
    const [snap, queue, overview] = await Promise.all([
      this.readSnapshot(),
      this.readQueue(),
      this.readOverview(),
    ]);
    return {
      exportedAt: new Date().toISOString(),
      offlineExport: true,
      pendingSyncCount: queue.length,
      settings: snap.settings,
      overview,
      sessions: snap.sessions,
      attempts: snap.attempts.slice(0, 500),
      gameSessions: snap.gameSessions,
    };
  }

  /** Flush queued offline mutations FIFO through the provided transport. */
  async flushQueue(
    transport: SyncTransport,
    isNetworkErr: (err: unknown) => boolean,
  ): Promise<FlushResult> {
    if (this.flushInFlight) {
      return this.flushInFlight;
    }

    const run = async (): Promise<FlushResult> => {
      let synced = 0;

      while (true) {
        const queue = await this.readQueue();
        if (queue.length === 0) {
          return { synced, remaining: 0, pausedReason: "none" };
        }
        const head = queue[0];

        try {
          if (head.kind === "saveSession") {
            const res = await transport.saveSession(head.payload);
            await this.runSerialized(async () => {
              const [snap, curQueue] = await Promise.all([
                this.readSnapshot(),
                this.readQueue(),
              ]);
              const idMap = new Map<string, string>();
              head.localAttemptIds.forEach((localId, idx) => {
                const remoteAtt = res.attempts[idx];
                if (remoteAtt) idMap.set(localId, remoteAtt.id);
              });

              snap.sessions = sortUniqueByIdDesc(
                [
                  res.session,
                  ...snap.sessions.filter((s) => s.id !== head.localSessionId),
                ],
                MAX_SESSIONS,
              );
              const localSet = new Set(head.localAttemptIds);
              snap.attempts = [
                ...res.attempts,
                ...snap.attempts.filter((a) => !localSet.has(a.id)),
              ].slice(0, MAX_ATTEMPTS);

              const nextQueue = curQueue
                .filter((m) => m.id !== head.id)
                .map((m) =>
                  m.kind === "updateAttempt" && idMap.has(m.attemptId)
                    ? { ...m, attemptId: idMap.get(m.attemptId)! }
                    : m,
                );
              await this.writeSnapshot(snap);
              await this.kv.set(QUEUE_KEY, nextQueue);
            });
          } else if (head.kind === "saveGameSession") {
            const res = await transport.saveGameSession(head.payload);
            await this.runSerialized(async () => {
              const [snap, curQueue] = await Promise.all([
                this.readSnapshot(),
                this.readQueue(),
              ]);
              snap.gameSessions = sortUniqueByIdDesc(
                [
                  res.session,
                  ...snap.gameSessions.filter(
                    (s) => s.id !== head.localGameSessionId,
                  ),
                ],
                MAX_GAME_SESSIONS,
              );
              snap.serverGameSummary = res.summary;
              await this.writeSnapshot(snap);
              await this.kv.set(
                QUEUE_KEY,
                curQueue.filter((m) => m.id !== head.id),
              );
            });
          } else if (head.kind === "updateAttempt") {
            try {
              const res = await transport.updateAttempt(
                head.attemptId,
                head.patch,
              );
              await this.runSerialized(async () => {
                const [snap, curQueue] = await Promise.all([
                  this.readSnapshot(),
                  this.readQueue(),
                ]);
                snap.attempts = snap.attempts.map((a) =>
                  a.id === res.attempt.id ? res.attempt : a,
                );
                await this.writeSnapshot(snap);
                await this.kv.set(
                  QUEUE_KEY,
                  curQueue.filter((m) => m.id !== head.id),
                );
              });
            } catch (err) {
              if (isHttpStatusError(err) && err.status === 404) {
                // Target attempt no longer exists on server; discard stale patch.
                await this.runSerialized(async () => {
                  const curQueue = await this.readQueue();
                  await this.kv.set(
                    QUEUE_KEY,
                    curQueue.filter((m) => m.id !== head.id),
                  );
                });
              } else {
                throw err;
              }
            }
          } else if (head.kind === "updateSettings") {
            const updated = await transport.updateSettings(head.patch);
            await this.runSerialized(async () => {
              const [snap, curQueue] = await Promise.all([
                this.readSnapshot(),
                this.readQueue(),
              ]);
              snap.settings = updated;
              await this.writeSnapshot(snap);
              await this.kv.set(
                QUEUE_KEY,
                curQueue.filter((m) => m.id !== head.id),
              );
            });
          }
          synced += 1;
        } catch (err) {
          const remaining = (await this.readQueue()).length;
          if (isNetworkErr(err)) {
            return { synced, remaining, pausedReason: "offline" };
          }
          if (
            isHttpStatusError(err) &&
            (err.status === 401 || err.status === 403)
          ) {
            return {
              synced,
              remaining,
              pausedReason: "auth",
              errorMessage: err.message,
            };
          }
          return {
            synced,
            remaining,
            pausedReason: "error",
            errorMessage:
              err instanceof Error ? err.message : "Sync failed unexpectedly",
          };
        }
      }
    };

    this.flushInFlight = run().finally(() => {
      this.flushInFlight = null;
    });
    return this.flushInFlight;
  }
}

export const offlineRepo = new OfflineRepository();
