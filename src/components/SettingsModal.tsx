"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { AlertCircle, Download, Eye, EyeOff, Trash2 } from "lucide-react";
import type { PublicSettings } from "@/lib/math";
import { api, hasAuthToken } from "@/lib/client/api";
import { listEnglishVoices } from "@/lib/client/audioEngine";
import { downloadExport } from "@/lib/client/export";
import { attachValidationSync } from "@/lib/client/validation";
import { NativeDialog } from "./NativeDialog";
import { RestoreBackup } from "./RestoreBackup";

export type ThemePreference = "system" | "light" | "dark";
type SettingsTabId = "general" | "voice" | "ai" | "data";

const SETTINGS_TABS: Array<{ id: SettingsTabId; label: string }> = [
  { id: "general", label: "General" },
  { id: "voice", label: "Voice" },
  { id: "ai", label: "AI Coach" },
  { id: "data", label: "Data" },
];

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  settings: PublicSettings;
  onSettingsUpdated: (next: PublicSettings) => void;
  themePref: ThemePreference;
  systemDark: boolean;
  onThemeChange: (pref: ThemePreference) => void;
  onDataReset: () => void;
  onDataRestored: (message: string) => void;
  /** An export, restore or reset failed after the dialog was closed, so it cannot show the error itself. */
  onDataError: (message: string) => void;
}

export function SettingsModal(props: SettingsModalProps) {
  const { open, onClose, settings } = props;
  return (
    <NativeDialog
      open={open}
      onClose={onClose}
      titleId="settings-dialog-title"
      title="Settings"
      wide
    >
      <SettingsFormBody
        key={`${String(open)}-${settings.targetMs}-${settings.speechRate}-${settings.aiProvider}-${String(settings.hasApiKey)}-${String(settings.cloudTtsEnabled)}-${String(settings.showTimingBar)}`}
        {...props}
        requestClose={onClose}
      />
    </NativeDialog>
  );
}

function SettingsFormBody({
  settings,
  onSettingsUpdated,
  themePref,
  systemDark,
  onThemeChange,
  onDataReset,
  onDataRestored,
  onDataError,
  requestClose,
}: SettingsModalProps & { requestClose: () => void }) {
  const uid = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const tabRefs = useRef<Partial<Record<SettingsTabId, HTMLButtonElement | null>>>({});

  const [activeTab, setActiveTab] = useState<SettingsTabId>("general");
  const [targetMs, setTargetMs] = useState(String(settings.targetMs));
  const [speechRate, setSpeechRate] = useState(settings.speechRate);
  const [voiceName, setVoiceName] = useState(settings.voiceName);
  const [soundEnabled, setSoundEnabled] = useState(settings.soundEnabled);
  const [cloudTtsEnabled, setCloudTtsEnabled] = useState(settings.cloudTtsEnabled);
  const [showTimingBar, setShowTimingBar] = useState(settings.showTimingBar);
  const [aiProvider, setAiProvider] = useState(settings.aiProvider);
  const [geminiPrimaryModel, setGeminiPrimaryModel] = useState(
    settings.geminiPrimaryModel,
  );
  const [geminiLiteModel, setGeminiLiteModel] = useState(settings.geminiLiteModel);
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [showKey, setShowKey] = useState(false);

  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() =>
    listEnglishVoices(),
  );
  const [saving, setSaving] = useState(false);
  const [testingAi, setTestingAi] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const mountedRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const showDataError = (what: string, err: unknown) => {
    const message = `${what}: ${err instanceof Error ? err.message : "please try again."}`;
    if (mountedRef.current) setFormError(message);
    else onDataError(message);
  };

  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    return attachValidationSync(form);
  }, []);

  useEffect(() => {
    const loadVoices = () => setVoices(listEnglishVoices());
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.addEventListener("voiceschanged", loadVoices);
      return () =>
        window.speechSynthesis.removeEventListener("voiceschanged", loadVoices);
    }
    return undefined;
  }, []);

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const focusedIdx = SETTINGS_TABS.findIndex(
      (t) => tabRefs.current[t.id] === document.activeElement,
    );
    const startIdx =
      focusedIdx >= 0
        ? focusedIdx
        : SETTINGS_TABS.findIndex((t) => t.id === activeTab);

    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") {
      nextIdx = (startIdx + 1) % SETTINGS_TABS.length;
    } else if (e.key === "ArrowLeft") {
      nextIdx = (startIdx - 1 + SETTINGS_TABS.length) % SETTINGS_TABS.length;
    } else if (e.key === "Home") {
      nextIdx = 0;
    } else if (e.key === "End") {
      nextIdx = SETTINGS_TABS.length - 1;
    }
    if (nextIdx !== null) {
      e.preventDefault();
      const targetTab = SETTINGS_TABS[nextIdx].id;
      setActiveTab(targetTab);
      tabRefs.current[targetTab]?.focus();
    }
  };

  const handleSave = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (!form.checkValidity()) {
      const firstInvalid = form.querySelector<HTMLElement>(":invalid");
      if (firstInvalid) {
        const panel = firstInvalid.closest<HTMLElement>("[data-settings-tab]");
        const panelTab = panel?.getAttribute("data-settings-tab") as
          | SettingsTabId
          | null;
        if (panelTab && panelTab !== activeTab) {
          setActiveTab(panelTab);
          requestAnimationFrame(() => firstInvalid.focus());
        } else {
          firstInvalid.focus();
        }
      }
      return;
    }

    setSaving(true);
    setFormError(null);
    try {
      const updated = await api.updateSettings({
        targetMs: Number.parseInt(targetMs, 10),
        speechRate,
        voiceName,
        soundEnabled,
        cloudTtsEnabled,
        showTimingBar,
        aiProvider,
        // Sent only when edited here: a tab opened before a deploy would otherwise pin the old default.
        geminiPrimaryModel:
          geminiPrimaryModel === settings.geminiPrimaryModel
            ? undefined
            : geminiPrimaryModel,
        geminiLiteModel:
          geminiLiteModel === settings.geminiLiteModel ? undefined : geminiLiteModel,
        geminiApiKey: apiKeyInput.trim() ? apiKeyInput.trim() : undefined,
      });
      onSettingsUpdated(updated);
      requestClose();
    } catch (err) {
      showDataError("Settings not saved", err);
    } finally {
      setSaving(false);
    }
  };

  const handleTestGemini = async () => {
    setTestingAi(true);
    setTestResult(null);
    try {
      const res = await api.testGeminiConnection({
        model: geminiLiteModel,
        apiKey: apiKeyInput.trim() || undefined,
      });
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : "Connection test failed",
      });
    } finally {
      setTestingAi(false);
    }
  };

  const handleExportClick = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    // Without sign-in the plain link does the job, and works best on iPhone.
    if (!hasAuthToken()) return;
    e.preventDefault();
    setFormError(null);
    try {
      await downloadExport();
    } catch (err) {
      showDataError("Export failed", err);
    }
  };

  const handleReset = async () => {
    if (resetting) return;
    setResetting(true);
    setFormError(null);
    try {
      await api.resetTrainingData();
    } catch (err) {
      showDataError("Reset did not finish", err);
      return;
    } finally {
      setResetting(false);
    }
    onDataReset();
    // If the dialog was closed and reopened meanwhile, leave the new one alone.
    if (mountedRef.current) {
      setConfirmReset(false);
      requestClose();
    }
  };

  return (
    <form ref={formRef} onSubmit={handleSave} className="stack-md">
      <div
        role="tablist"
        aria-label="Settings categories"
        className="games-tablist"
        onKeyDown={handleTabKeyDown}
        {...({ focusgroup: "tablist nomemory" } as Record<string, string>)}
      >
        {SETTINGS_TABS.map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                tabRefs.current[tab.id] = el;
              }}
              type="button"
              role="tab"
              id={`${uid}-tab-${tab.id}`}
              className="games-tab"
              aria-selected={isSelected}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              {...(isSelected ? { focusgroupstart: "" } : {})}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab 1: General */}
      <div
        role="tabpanel"
        aria-labelledby={`${uid}-tab-general`}
        data-settings-tab="general"
        hidden={activeTab !== "general"}
        className="stack-md"
      >
        <fieldset className="control-group">
          <legend>Color Theme</legend>
          <div className="segmented-control">
            {(
              [
                {
                  id: "system",
                  label: `System (${systemDark ? "dark" : "light"})`,
                },
                { id: "light", label: "Light" },
                { id: "dark", label: "Dark" },
              ] as Array<{ id: ThemePreference; label: string }>
            ).map((opt) => (
              <div key={opt.id} className="choice-chip">
                <input
                  type="radio"
                  id={`theme-${opt.id}`}
                  name="theme-pref"
                  checked={themePref === opt.id}
                  onChange={() => onThemeChange(opt.id)}
                />
                <label htmlFor={`theme-${opt.id}`}>{opt.label}</label>
              </div>
            ))}
          </div>
        </fieldset>

        <div className="field divider-top">
          <label htmlFor="set-target-ms">Slow-Solve Threshold (800–15000 ms)</label>
          <span id="set-target-hint" className="hint">
            Correct answers slower than this flag for review.
          </span>
          <input
            id="set-target-ms"
            className="input mono"
            style={{ maxInlineSize: "240px" }}
            type="text"
            inputMode="numeric"
            autoFocus
            required
            pattern="^(?:[89][0-9]{2}|[1-9][0-9]{3}|1[0-4][0-9]{3}|15000)$"
            aria-describedby="set-target-hint"
            data-error="set-target-err"
            value={targetMs}
            onChange={(e) => setTargetMs(e.target.value)}
          />
          <div id="set-target-err" className="field-error-msg">
            <AlertCircle size={14} aria-hidden="true" />
            <span>Error: Enter a threshold between 800 and 15000 ms.</span>
          </div>
        </div>

        <label
          htmlFor="set-sound-enabled"
          className="divider-top"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.55rem",
            cursor: "pointer",
            fontSize: "0.875rem",
          }}
        >
          <input
            id="set-sound-enabled"
            type="checkbox"
            checked={soundEnabled}
            onChange={(e) => setSoundEnabled(e.target.checked)}
          />
          Play tactile audio cues on hit / miss
        </label>

        <label
          htmlFor="set-show-timing-bar"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.55rem",
            cursor: "pointer",
            fontSize: "0.875rem",
          }}
        >
          <input
            id="set-show-timing-bar"
            type="checkbox"
            checked={showTimingBar}
            onChange={(e) => setShowTimingBar(e.target.checked)}
          />
          Show timing bar during drills and games
        </label>
      </div>

      {/* Tab 2: Voice */}
      <div
        role="tabpanel"
        aria-labelledby={`${uid}-tab-voice`}
        data-settings-tab="voice"
        hidden={activeTab !== "voice"}
        className="stack-md"
      >
        <div className="field">
          <label htmlFor="set-speech-rate">
            Voice Speech Rate ({speechRate.toFixed(2)}×)
          </label>
          <span className="hint">Quant desks typically train at 1.2×–1.5×.</span>
          <input
            id="set-speech-rate"
            type="range"
            min="0.8"
            max="2.0"
            step="0.05"
            value={speechRate}
            onChange={(e) => setSpeechRate(Number(e.target.value))}
          />
        </div>

        <div className="field divider-top">
          <label htmlFor="set-voice">Browser Synthesis Voice</label>
          <select
            id="set-voice"
            className="select"
            value={voiceName}
            onChange={(e) => setVoiceName(e.target.value)}
          >
            <option value="">Default English Voice</option>
            {voices.map((v) => (
              <option key={v.name} value={v.name}>
                {v.name} ({v.lang})
              </option>
            ))}
          </select>
        </div>

        <label
          htmlFor="set-cloud-tts-enabled"
          className="divider-top"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.55rem",
            cursor: "pointer",
            fontSize: "0.875rem",
          }}
        >
          <input
            id="set-cloud-tts-enabled"
            type="checkbox"
            checked={cloudTtsEnabled}
            onChange={(e) => setCloudTtsEnabled(e.target.checked)}
          />
          Prefer Google Cloud Neural TTS (recommended for iPhone; auto-falls back to Web Speech)
        </label>
      </div>

      {/* Tab 3: AI Coach */}
      <div
        role="tabpanel"
        aria-labelledby={`${uid}-tab-ai`}
        data-settings-tab="ai"
        hidden={activeTab !== "ai"}
        className="stack-md"
      >
        <div className="field">
          <label htmlFor="set-ai-provider">Active Coach Mode</label>
          <span className="hint">
            Cloud Run automatically reads Secret Manager <code>GEMINI_API_KEY</code> when set.
          </span>
          <select
            id="set-ai-provider"
            className="select"
            value={aiProvider}
            onChange={(e) =>
              setAiProvider(e.target.value as PublicSettings["aiProvider"])
            }
          >
            <option value="builtin">Built-in Math Engine (Offline)</option>
            <option value="gemini">Google Gemini API (Primary + Lite)</option>
          </select>
        </div>

        {aiProvider === "gemini" && (
          <div className="stack-md divider-top">
            <div className="dialog-review-grid">
              <div className="field">
                <label htmlFor="set-gemini-primary">
                  Primary Model (Diagnostics &amp; Plans)
                </label>
                <input
                  id="set-gemini-primary"
                  className="input mono"
                  type="text"
                  required
                  value={geminiPrimaryModel}
                  onChange={(e) => setGeminiPrimaryModel(e.target.value)}
                />
              </div>

              <div className="field">
                <label htmlFor="set-gemini-lite">
                  Lite Model (Fast Mistake Q&amp;A)
                </label>
                <input
                  id="set-gemini-lite"
                  className="input mono"
                  type="text"
                  required
                  value={geminiLiteModel}
                  onChange={(e) => setGeminiLiteModel(e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="set-gemini-key">
                Gemini API Key{" "}
                {settings.hasApiKey ? `(Configured: ${settings.maskedApiKey})` : ""}
              </label>
              <div style={{ display: "flex", gap: "0.5rem" }}>
                <input
                  id="set-gemini-key"
                  className="input mono"
                  style={{ flex: 1 }}
                  type={showKey ? "text" : "password"}
                  autoComplete="off"
                  value={apiKeyInput}
                  onChange={(e) => setApiKeyInput(e.target.value)}
                  placeholder={
                    settings.hasApiKey
                      ? "Leave blank to keep Secret Manager / saved key"
                      : "Paste Google AI Studio Gemini key"
                  }
                />
                <button
                  type="button"
                  className="btn"
                  aria-pressed={showKey}
                  aria-label={showKey ? "Hide Gemini key" : "Show Gemini key"}
                  onClick={() => setShowKey((s) => !s)}
                >
                  {showKey ? (
                    <EyeOff size={16} aria-hidden="true" />
                  ) : (
                    <Eye size={16} aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            <div className="badge-row">
              <button
                type="button"
                className="btn btn-sm"
                disabled={testingAi}
                onClick={() => void handleTestGemini()}
              >
                {testingAi ? "Testing Gemini…" : "Test Gemini Connection"}
              </button>
              {settings.hasApiKey && (
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={async () => {
                    const updated = await api.updateSettings({
                      geminiApiKey: null,
                    });
                    onSettingsUpdated(updated);
                    setTestResult({
                      ok: true,
                      message: "Cleared custom Gemini key override.",
                    });
                  }}
                >
                  Clear Custom Key
                </button>
              )}
            </div>

            {testResult && (
              <div
                className={`feedback-banner ${
                  testResult.ok ? "feedback-ok" : "feedback-err"
                }`}
              >
                <span>{testResult.message}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Tab 4: Data */}
      <div
        role="tabpanel"
        aria-labelledby={`${uid}-tab-data`}
        data-settings-tab="data"
        hidden={activeTab !== "data"}
        className="stack-md"
      >
        <div className="flat-row-inline">
          <div>
            <strong style={{ fontSize: "0.9rem" }}>Storage Backend</strong>
            <p className="hint">
              {settings.storageBackend === "gcp"
                ? "Cloud Firestore + GCS"
                : "Local JSON (.local-data)"}
            </p>
          </div>
          <a
            className="btn btn-sm"
            href="/api/export"
            download="deskmath-export.json"
            onClick={(e) => void handleExportClick(e)}
          >
            <Download size={14} aria-hidden="true" /> Export JSON Backup
          </a>
        </div>
        <p className="hint">
          The backup holds every drill, question, review card, game and coach
          message, plus your settings. It never includes your Gemini key.
        </p>
        <RestoreBackup
          onStart={() => setFormError(null)}
          onError={showDataError}
          onRestored={(message) => {
            onDataRestored(message);
            if (mountedRef.current) requestClose();
          }}
        />

        <div className="danger-zone">
          <div>
            <strong style={{ fontSize: "0.9rem", color: "var(--err)" }}>
              Reset Training History
            </strong>
            <p className="hint">
              Delete all sessions, attempts, spaced cards, and coach messages.
            </p>
          </div>

          {!confirmReset ? (
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={() => setConfirmReset(true)}
            >
              <Trash2 size={14} aria-hidden="true" /> Reset Training History
            </button>
          ) : (
            <div className="badge-row">
              <span id="reset-confirm-desc" className="hint">
                Confirm permanent wipe?
              </span>
              <button
                type="button"
                className="btn btn-sm"
                autoFocus
                aria-describedby="reset-confirm-desc"
                onClick={() => setConfirmReset(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                aria-describedby="reset-confirm-desc"
                aria-disabled={resetting ? "true" : undefined}
                onClick={() => void handleReset()}
              >
                {resetting ? "Wiping…" : "Confirm Wipe All Data"}
              </button>
            </div>
          )}
        </div>
      </div>

      {formError && (
        <div className="feedback-banner feedback-err" role="alert">
          <span>{formError}</span>
        </div>
      )}

      <div className="dialog-footer">
        <button type="button" className="btn" onClick={requestClose}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? "Saving…" : "Save Settings"}
        </button>
      </div>
    </form>
  );
}

