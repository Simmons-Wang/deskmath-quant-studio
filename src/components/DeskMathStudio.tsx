"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  ChartCandlestick,
  Download,
  ListChecks,
  LogIn,
  LogOut,
  MessageSquare,
  Settings,
  Zap,
} from "lucide-react";
import {
  DEFAULT_GEMINI_LITE_MODEL,
  DEFAULT_GEMINI_PRIMARY_MODEL,
} from "@/lib/aiModels";
import {
  buildMistakeReplayConfig,
  buildPatternFocusConfig,
  buildTargetedDrillConfig,
  createDefaultDrillConfig,
  DRILL_PRESETS,
  formatPatternLabel,
  getTargetedDrillMeta,
  type AttemptRecord,
  type ClassicTargetedDrillId,
  type DrillConfig,
  type Operation,
  type OverviewStats,
  type PublicAuthConfig,
  type PublicSettings,
  type RecommendedDrill,
  type SaveSessionInput,
  type SpacedCard,
} from "@/lib/math";
import {
  buildOtExamConfig,
  buildQuantTrackConfig,
  getOtExamMeta,
  getQuantTrackMeta,
} from "@/lib/quantDrills";
import {
  buildProbDrillConfig,
  getProbDrillMeta,
} from "@/lib/probDrills";
import { isUnreviewedIssue, weaknessProfile } from "@/lib/telemetry";
import { api, setAuthTokenGetter } from "@/lib/client/api";
import {
  getFirebaseClientAuth,
  onAuthStateChanged,
  signInWithGoogleSmart,
  signOut,
  type User,
} from "@/lib/client/firebaseAuth";
import {
  createEmptyGameStatsSummary,
  type GameStatsSummary,
} from "@/lib/games/types";
import { AnalyticsWorkbench } from "./AnalyticsWorkbench";
import { CoachWorkbench } from "./CoachWorkbench";
import { GamesHub } from "./games/GamesHub";
import { MistakesWorkbench } from "./MistakesWorkbench";
import { NativeDialog } from "./NativeDialog";
import { SettingsModal, type ThemePreference } from "./SettingsModal";
import { TrainArena } from "./TrainArena";

type NavViewId = "train" | "games" | "mistakes" | "coach" | "analytics";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function readInitialTheme(): ThemePreference {
  if (typeof window === "undefined") return "system";
  try {
    const val = localStorage.getItem("color-scheme");
    if (val === "light" || val === "dark") return val;
  } catch {
    // ignore storage error
  }
  return "system";
}

function applyThemeToMeta(pref: ThemePreference): void {
  if (typeof document === "undefined") return;
  const meta = document.querySelector('meta[name="color-scheme"]');
  if (meta) {
    meta.setAttribute("content", pref === "system" ? "light dark" : pref);
  }
}

export function DeskMathStudio() {
  const [activeView, setActiveView] = useState<NavViewId>("train");
  const [config, setConfig] = useState<DrillConfig>(createDefaultDrillConfig);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [authConfig, setAuthConfig] = useState<PublicAuthConfig | null>(null);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  const [canInstall, setCanInstall] = useState<boolean>(() =>
    typeof window !== "undefined" &&
    typeof (Navigator.prototype as unknown as { install?: () => Promise<void> })
      .install === "function",
  );
  const [isInstalling, setIsInstalling] = useState(false);
  const deferredPromptRef = useRef<BeforeInstallPromptEvent | null>(null);

  const [themePref, setThemePref] = useState<ThemePreference>(readInitialTheme);
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false,
  );

  const [settings, setSettings] = useState<PublicSettings>({
    targetMs: 3500,
    speechRate: 1.25,
    voiceName: "",
    soundEnabled: true,
    cloudTtsEnabled: false,
    showTimingBar: false,
    aiProvider: "builtin",
    geminiPrimaryModel: DEFAULT_GEMINI_PRIMARY_MODEL,
    geminiLiteModel: DEFAULT_GEMINI_LITE_MODEL,
    hasApiKey: false,
    maskedApiKey: null,
    storageBackend: "local",
  });
  const [overview, setOverview] = useState<OverviewStats | null>(null);
  const [spacedCards, setSpacedCards] = useState<SpacedCard[]>([]);
  const [backendError, setBackendError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [unsavedDrills, setUnsavedDrills] = useState<
    Array<{ payload: SaveSessionInput; reason: string }>
  >([]);
  const [retryingDrills, setRetryingDrills] = useState(false);

  const [sessionFilter, setSessionFilter] = useState<string>("");
  const [pendingCoachRequest, setPendingCoachRequest] = useState<{
    attemptId: string | null;
    question: string;
  } | null>(null);
  const [isDrillRunning, setIsDrillRunning] = useState(false);
  const [isGameRunning, setIsGameRunning] = useState(false);
  const [pendingNavView, setPendingNavView] = useState<NavViewId | null>(null);
  const [gameStats, setGameStats] = useState<GameStatsSummary>(
    createEmptyGameStatsSummary,
  );
  const [liveMessage, setLiveMessage] = useState("");

  const announce = useCallback((msg: string) => {
    setLiveMessage("");
    requestAnimationFrame(() => setLiveMessage(msg));
  }, []);

  useEffect(() => {
    applyThemeToMeta(themePref);
  }, [themePref]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onMqChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", onMqChange);

    const onStorage = (e: StorageEvent) => {
      if (e.key === "color-scheme") {
        const next: ThemePreference =
          e.newValue === "light" || e.newValue === "dark"
            ? e.newValue
            : "system";
        setThemePref(next);
        applyThemeToMeta(next);
      }
    };
    window.addEventListener("storage", onStorage);

    return () => {
      mq.removeEventListener("change", onMqChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const handleThemeChange = (pref: ThemePreference) => {
    document.documentElement.classList.add("theme-switching");
    setThemePref(pref);
    applyThemeToMeta(pref);
    void document.documentElement.offsetHeight;
    requestAnimationFrame(() => {
      document.documentElement.classList.remove("theme-switching");
    });
    try {
      if (pref === "system") {
        localStorage.removeItem("color-scheme");
      } else {
        localStorage.setItem("color-scheme", pref);
      }
    } catch {
      // ignore storage error
    }
  };

  useEffect(() => {
    const titles: Record<NavViewId, string> = {
      train: "Train | DeskMath Quant Studio",
      games: "Trading Games | DeskMath Quant Studio",
      mistakes: "Mistakes Review | DeskMath Quant Studio",
      coach: "Gemini Quant Coach | DeskMath Quant Studio",
      analytics: "Speed Analytics | DeskMath Quant Studio",
    };
    document.title = titles[activeView];
  }, [activeView]);

  const { targetMs, speechRate } = settings;
  const weakness = useMemo(
    () => overview && weaknessProfile(overview, { targetMs, speechRate }),
    [overview, targetMs, speechRate],
  );

  /** Loads what a saved drill changes, or everything. The history behind it is large, so load no more than needed. */
  const refreshTelemetry = useCallback(async (changed: "drills" | "everything") => {
    try {
      const [ov, sr, rest] = await Promise.all([
        api.getOverview(),
        api.getSpacedDeck(),
        changed === "everything"
          ? Promise.all([api.getSettings(), api.getGameSessions({ limit: 20 })])
          : null,
      ]);
      setOverview(ov);
      setSpacedCards(sr.cards);
      if (rest) {
        const [st, gs] = rest;
        setSettings(st);
        setGameStats(gs.summary);
        setConfig((prev) => ({
          ...prev,
          targetMs: st.targetMs,
          speechRate: st.speechRate,
        }));
      }
      setBackendError(null);
    } catch (err) {
      setBackendError(
        err instanceof Error ? err.message : "Unable to load telemetry",
      );
    }
  }, []);

  const handleAttemptUpdated = useCallback((before: AttemptRecord, after: AttemptRecord) => {
    const change = Number(isUnreviewedIssue(after)) - Number(isUnreviewedIssue(before));
    setOverview(
      (prev) =>
        prev && {
          ...prev,
          unreviewedIssuesCount: Math.max(0, prev.unreviewedIssuesCount + change),
        },
    );
  }, []);

  const handleSaveLost = useCallback(
    (payload: SaveSessionInput, reason: string) =>
      setUnsavedDrills((prev) => [...prev, { payload, reason }]),
    [],
  );

  const handleRetryDrills = async () => {
    if (retryingDrills) return;
    setRetryingDrills(true);
    let saved = 0;
    for (const { payload } of unsavedDrills) {
      try {
        await api.saveSession(payload);
        saved += 1;
        setUnsavedDrills((prev) => prev.filter((d) => d.payload !== payload));
      } catch (err) {
        const reason = err instanceof Error ? err.message : "Could not save";
        setUnsavedDrills((prev) =>
          prev.map((d) => (d.payload === payload ? { payload, reason } : d)),
        );
      }
    }
    setRetryingDrills(false);
    if (saved > 0) {
      announce(saved === 1 ? "Drill saved." : `${saved} drills saved.`);
      await refreshTelemetry("drills");
    }
  };

  // Bootstrap Auth Config + Telemetry
  useEffect(() => {
    let active = true;
    let unsubscribeAuth: (() => void) | null = null;

    (async () => {
      try {
        const cfg = await api.getAuthConfig();
        if (!active) return;
        setAuthConfig(cfg);

        if (!cfg.authRequired) {
          setAuthLoading(false);
          await refreshTelemetry("everything");
          return;
        }

        const auth = getFirebaseClientAuth(cfg);
        if (!auth) {
          setAuthError(
            "AUTH_REQUIRED=true is enabled, but Firebase client variables are missing.",
          );
          setAuthLoading(false);
          return;
        }

        unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
          if (!active) return;
          setAuthUser(user);
          if (user) {
            setAuthTokenGetter(() => user.getIdToken());
            setAuthLoading(false);
            await refreshTelemetry("everything");
          } else {
            setAuthTokenGetter(null);
            setAuthLoading(false);
          }
        });
      } catch (err) {
        if (!active) return;
        setAuthLoading(false);
        setBackendError(
          err instanceof Error ? err.message : "Failed to initialize app",
        );
      }
    })();

    return () => {
      active = false;
      unsubscribeAuth?.();
    };
  }, [refreshTelemetry]);

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      deferredPromptRef.current = event as BeforeInstallPromptEvent;
      setCanInstall(true);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    return () =>
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
  }, []);

  const handleInstallApp = async () => {
    if (isInstalling) return;
    setIsInstalling(true);
    const nav = navigator as unknown as { install?: () => Promise<void> };
    const supportsWebInstall = typeof nav.install === "function";
    try {
      if (supportsWebInstall && nav.install) {
        await nav.install();
        setCanInstall(false);
        announce("App installed or opened.");
      } else if (deferredPromptRef.current) {
        const promptEvent = deferredPromptRef.current;
        deferredPromptRef.current = null;
        await promptEvent.prompt();
        const { outcome } = await promptEvent.userChoice;
        announce(
          outcome === "accepted" ? "App installed." : "Installation canceled.",
        );
        if (!deferredPromptRef.current) {
          setCanInstall(false);
        }
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        announce("Installation was canceled.");
      } else {
        announce("Installation could not start.");
        console.error(error);
      }
    } finally {
      setIsInstalling(false);
    }
  };

  const handleToggleTimingBar = useCallback(async (next: boolean) => {
    setSettings((prev) => ({ ...prev, showTimingBar: next }));
    try {
      const updated = await api.updateSettings({ showTimingBar: next });
      setSettings(updated);
      announce(next ? "Timing bar enabled." : "Timing bar hidden.");
    } catch (err) {
      setBackendError(
        err instanceof Error ? err.message : "Failed to save timing bar preference",
      );
    }
  }, [announce]);

  const requestViewChange = useCallback(
    (next: NavViewId) => {
      if (next !== activeView && activeView === "games" && isGameRunning) {
        setPendingNavView(next);
        return;
      }
      setActiveView(next);
    },
    [activeView, isGameRunning],
  );

  const handleStartMistakeReplay = useCallback(async () => {
    try {
      const res = await api.getAttempts({ issueFilter: "issues", limit: 25 });
      if (res.attempts.length === 0) {
        announce("No flagged mistakes or slow solves to replay yet.");
        return;
      }
      setConfig((prev) => buildMistakeReplayConfig(res.attempts, prev));
      requestViewChange("train");
      announce(`Loaded mistake replay drill (${Math.min(res.attempts.length, 10)} issues).`);
    } catch (err) {
      setBackendError(
        err instanceof Error ? err.message : "Could not load mistake replay queue",
      );
    }
  }, [announce, requestViewChange]);

  const handleStartPatternFocus = useCallback(
    (patternTag: string, op: Operation) => {
      setConfig((prev) => buildPatternFocusConfig(patternTag, op, prev));
      requestViewChange("train");
      announce(`Loaded pattern focus drill: ${formatPatternLabel(patternTag)}`);
    },
    [announce, requestViewChange],
  );

  const handleLaunchRecommendedDrill = (drill: RecommendedDrill) => {
    setConfig((prev) => {
      const tid = drill.targetedDrillId;
      if (tid) {
        const classicMeta = getTargetedDrillMeta(tid as ClassicTargetedDrillId);
        if (classicMeta) {
          const targeted = buildTargetedDrillConfig(classicMeta.id, prev);
          return {
            ...targeted,
            mode: drill.mode ?? targeted.mode,
            targetMs: drill.targetMs ?? targeted.targetMs,
            speechRate: settings.speechRate,
            examRule: null,
          };
        }
        const otMeta = getOtExamMeta(tid);
        if (otMeta) {
          return buildOtExamConfig(otMeta.id, prev);
        }
        const trackMeta = getQuantTrackMeta(tid);
        if (trackMeta) {
          return buildQuantTrackConfig(trackMeta.id, prev);
        }
        const probMeta = getProbDrillMeta(tid);
        if (probMeta) {
          return buildProbDrillConfig(probMeta.id, prev);
        }
      }
      if (drill.targetedDrillId === "pattern_focus" && drill.targetPatternTag) {
        return buildPatternFocusConfig(
          drill.targetPatternTag,
          drill.operations[0] ?? "mul",
          prev,
        );
      }
      const base = structuredClone(DRILL_PRESETS.weakness_drill.config);
      return {
        ...base,
        preset: drill.preset === "targeted" ? "weakness_drill" : drill.preset,
        mode: drill.mode ?? prev.mode,
        operations: drill.operations.length > 0 ? drill.operations : prev.operations,
        operationWeights: drill.operationWeights,
        targetMs: drill.targetMs ?? settings.targetMs,
        blindVoiceMode: prev.blindVoiceMode,
        speechRate: settings.speechRate,
        targetedDrillId: null,
        targetedDrillLabel: null,
        targetPatternTag: null,
        seededProblems: undefined,
        examRule: null,
      };
    });
    requestViewChange("train");
    announce(`Loaded recommended drill: ${drill.label}`);
  };

  const unreviewedCount = overview?.unreviewedIssuesCount ?? 0;

  if (authConfig?.authRequired && !authLoading && !authUser) {
    return (
      <div
        className="app-frame"
        style={{ display: "grid", placeItems: "center", padding: "1.5rem" }}
      >
        <section
          className="panel stack-lg"
          style={{ maxInlineSize: "420px", textAlign: "center" }}
        >
          <div className="brand" style={{ justifyContent: "center" }}>
            <div className="brand-mark" aria-hidden="true">
              ∑
            </div>
            <div style={{ textAlign: "start" }}>
              <h1 className="brand-title">DeskMath Quant Studio</h1>
              <p className="brand-sub">Google Cloud Private Instance</p>
            </div>
          </div>
          <p className="section-sub">
            Sign in with your authorized Google account to access your Firestore
            speed history and Gemini Quant Coach.
          </p>
          {authError && (
            <div className="feedback-banner feedback-err">
              <AlertTriangle size={16} aria-hidden="true" />
              <span>{authError}</span>
            </div>
          )}
          <button
            type="button"
            className="btn btn-primary"
            onClick={async () => {
              setAuthError(null);
              try {
                const auth = getFirebaseClientAuth(authConfig);
                if (auth) await signInWithGoogleSmart(auth);
              } catch (err) {
                setAuthError(
                  err instanceof Error ? err.message : "Google Sign-In failed",
                );
              }
            }}
          >
            <LogIn size={16} aria-hidden="true" /> Sign in with Google
          </button>
        </section>
      </div>
    );
  }

  return (
    <div
      className={
        (isDrillRunning && activeView === "train") ||
        (isGameRunning && activeView === "games")
          ? "app-frame is-drilling"
          : "app-frame"
      }
    >
      <a href="#main-content" className="skip-link visually-hidden">
        Skip to main content
      </a>

      <div role="status" aria-live="polite" className="visually-hidden">
        {liveMessage}
      </div>

      <header className="app-header">
        <div className="header-inner">
          <div className="brand">
            <div className="brand-mark" aria-hidden="true">
              ∑
            </div>
            <div>
              <h1 className="brand-title">DeskMath Quant Studio</h1>
              <p className="brand-sub">Mental Math · Trading Games</p>
            </div>
          </div>

          <div className="toolbar">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              hidden={!canInstall}
              aria-disabled={isInstalling ? "true" : undefined}
              onClick={() => void handleInstallApp()}
            >
              <Download size={15} aria-hidden="true" />{" "}
              <span className="header-install-label">Install App</span>
            </button>

            {authConfig?.authRequired && authUser && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={async () => {
                  const auth = getFirebaseClientAuth(authConfig);
                  if (auth) await signOut(auth);
                }}
              >
                <LogOut size={15} aria-hidden="true" /> Sign out
              </button>
            )}

            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setSettingsOpen(true)}
            >
              <Settings size={15} aria-hidden="true" /> Settings
            </button>
          </div>
        </div>
      </header>

      {/* Single semantic <nav className="app-nav"> — bottom 5-col bar on iPhone, sticky 232px rail on PC */}
      <nav className="app-nav" aria-label="Primary">
        <button
          type="button"
          className="nav-item"
          aria-current={activeView === "train" ? "page" : undefined}
          onClick={() => requestViewChange("train")}
        >
          <Zap size={18} aria-hidden="true" />
          <span>Train</span>
        </button>

        <button
          type="button"
          className="nav-item"
          aria-current={activeView === "games" ? "page" : undefined}
          onClick={() => requestViewChange("games")}
        >
          <ChartCandlestick size={18} aria-hidden="true" />
          <span>Games</span>
        </button>

        <button
          type="button"
          className="nav-item"
          aria-current={activeView === "mistakes" ? "page" : undefined}
          onClick={() => requestViewChange("mistakes")}
        >
          <ListChecks size={18} aria-hidden="true" />
          <span>Mistakes</span>
          {unreviewedCount > 0 && (
            <span
              className="nav-badge"
              aria-label={`${unreviewedCount} unreviewed issues`}
            >
              {unreviewedCount}
            </span>
          )}
        </button>

        <button
          type="button"
          className="nav-item"
          aria-current={activeView === "coach" ? "page" : undefined}
          onClick={() => requestViewChange("coach")}
        >
          <MessageSquare size={18} aria-hidden="true" />
          <span>Coach</span>
        </button>

        <button
          type="button"
          className="nav-item"
          aria-current={activeView === "analytics" ? "page" : undefined}
          onClick={() => requestViewChange("analytics")}
        >
          <BarChart3 size={18} aria-hidden="true" />
          <span>Analytics</span>
        </button>
      </nav>

      <main id="main-content" className="app-main" tabIndex={-1}>
        {backendError && (
          <div
            className="feedback-banner feedback-err"
            style={{ marginBlockEnd: "1rem", inlineSize: "100%" }}
            role="alert"
          >
            <AlertTriangle size={16} aria-hidden="true" />
            <span>{backendError}</span>
          </div>
        )}

        {notice && (
          <div
            className="feedback-banner feedback-ok"
            style={{ marginBlockEnd: "1rem", inlineSize: "100%", flexWrap: "wrap" }}
            role="status"
          >
            <span style={{ flex: "1 1 14rem" }}>{notice}</span>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => setNotice(null)}
            >
              Dismiss
            </button>
          </div>
        )}

        {unsavedDrills.length > 0 && (
          <div
            className="feedback-banner feedback-err"
            style={{ marginBlockEnd: "1rem", inlineSize: "100%", flexWrap: "wrap" }}
            role="alert"
          >
            <AlertTriangle size={16} aria-hidden="true" />
            <span style={{ flex: "1 1 14rem", overflowWrap: "anywhere" }}>
              {unsavedDrills.length === 1
                ? "A finished drill was not saved"
                : `${unsavedDrills.length} finished drills were not saved`}{" "}
              ({unsavedDrills[unsavedDrills.length - 1].reason}). Closing the app
              loses {unsavedDrills.length === 1 ? "it" : "them"}.
            </span>
            <button
              type="button"
              className="btn btn-sm"
              aria-disabled={retryingDrills ? "true" : undefined}
              onClick={() => void handleRetryDrills()}
            >
              {retryingDrills ? "Saving…" : "Retry save"}
            </button>
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              onClick={() => setUnsavedDrills([])}
            >
              Discard
            </button>
          </div>
        )}

        {activeView === "train" && (
          <TrainArena
            config={config}
            onChangeConfig={setConfig}
            settings={settings}
            overview={overview}
            spacedCards={spacedCards}
            weaknessWeights={
              weakness?.weights ?? { add: 1, sub: 1, mul: 1.4, div: 1.3 }
            }
            onSessionSaved={() => {
              void refreshTelemetry("drills");
            }}
            onSaveLost={handleSaveLost}
            onOpenMistakes={(sid) => {
              setSessionFilter(sid ?? "");
              setActiveView("mistakes");
            }}
            onAskCoachAboutAttempt={(attemptId) => {
              setPendingCoachRequest({
                attemptId,
                question:
                  "Analyze this mistake, explain why it happened, and give me the fastest mental trick for it.",
              });
              setActiveView("coach");
            }}
            onStartMistakeReplay={handleStartMistakeReplay}
            onStartPatternFocus={handleStartPatternFocus}
            onToggleTimingBar={handleToggleTimingBar}
            onActiveChange={setIsDrillRunning}
            announce={announce}
          />
        )}

        {activeView === "games" && (
          <GamesHub
            gameStats={gameStats}
            showTimingBar={settings.showTimingBar}
            onToggleTimingBar={handleToggleTimingBar}
            onStatsRefreshed={setGameStats}
            onActiveChange={setIsGameRunning}
            announce={announce}
          />
        )}

        {activeView === "mistakes" && (
          <MistakesWorkbench
            sessionFilter={sessionFilter}
            onClearSessionFilter={() => setSessionFilter("")}
            onAskCoachAboutAttempt={(attemptId, customPrompt) => {
              setPendingCoachRequest({
                attemptId,
                question:
                  customPrompt ??
                  "Analyze this mistake and give me the fastest mental shortcut.",
              });
              setActiveView("coach");
            }}
            onDrillMistakes={handleStartMistakeReplay}
            onAttemptUpdated={handleAttemptUpdated}
          />
        )}

        {activeView === "coach" && (
          <CoachWorkbench
            weakness={weakness}
            settings={settings}
            pendingCoachRequest={pendingCoachRequest}
            onConsumePendingRequest={() => setPendingCoachRequest(null)}
            onLaunchRecommendedDrill={handleLaunchRecommendedDrill}
          />
        )}

        {activeView === "analytics" && (
          <AnalyticsWorkbench
            overview={overview}
            gameStats={gameStats}
            onInspectSession={(sid) => {
              setSessionFilter(sid);
              setActiveView("mistakes");
            }}
            onDrillPattern={handleStartPatternFocus}
          />
        )}
      </main>

      <NativeDialog
        open={pendingNavView !== null}
        onClose={() => setPendingNavView(null)}
        titleId="leave-active-game-title"
        title="Leave active game?"
        closedBy="closerequest"
      >
        <p>
          Your active trading game round is still in progress. Leaving now will
          end the round without saving it.
        </p>
        <div className="dialog-footer">
          <button
            type="button"
            className="btn"
            autoFocus
            onClick={() => setPendingNavView(null)}
          >
            Keep Playing
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => {
              const target = pendingNavView;
              setPendingNavView(null);
              setIsGameRunning(false);
              if (target) setActiveView(target);
            }}
          >
            Leave Game
          </button>
        </div>
      </NativeDialog>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onSettingsUpdated={(next) => {
          setSettings(next);
          setConfig((prev) => ({
            ...prev,
            targetMs: next.targetMs,
            speechRate: next.speechRate,
          }));
          announce("Settings saved.");
        }}
        themePref={themePref}
        systemDark={systemDark}
        onThemeChange={handleThemeChange}
        onDataReset={() => {
          void refreshTelemetry("everything");
          announce("Training data reset.");
        }}
        onDataRestored={(message) => {
          setNotice(message);
          void refreshTelemetry("everything");
        }}
        onDataError={setBackendError}
      />
    </div>
  );
}
