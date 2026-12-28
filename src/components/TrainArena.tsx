"use client";

import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  ChevronDown,
  Clock,
  Eye,
  EyeOff,
  Headphones,
  Keyboard,
  Mic,
  MicOff,
  Play,
  RotateCcw,
  SkipForward,
  Sliders,
  Sparkles,
  Square,
  Volume2,
  XCircle,
} from "lucide-react";
import {
  analyzeProblemTrick,
  buildTargetedDrillConfig,
  canConfigProduceNegative,
  classifyAttemptError,
  DRILL_PRESETS,
  ERROR_CATEGORY_LABEL,
  formatPatternLabel,
  formatProblemDisplay,
  getTargetedDrillMeta,
  OP_LABEL,
  OP_SYMBOL,
  parseSpokenTranscript,
  TARGETED_DRILLS,
  type AnswerKind,
  type AttemptRecord,
  type AttemptStatus,
  type ClassicTargetedDrillId,
  type DrillConfig,
  type MathProblem,
  type Operation,
  type OtExamId,
  type OverviewStats,
  type PresetId,
  type ProbDifficulty,
  type ProbDrillId,
  type PublicSettings,
  type QuantTrackId,
  type ResponseFormat,
  type SaveSessionInput,
  type SessionRecord,
  type SpacedCard,
  type SubmissionMode,
  type TrainingMode,
  type TrickAnalysis,
} from "@/lib/math";
import {
  buildProbDrillConfig,
  getProbDrillMeta,
  isProbDrillId,
  PROB_DRILLS,
  type ProbCategory,
} from "@/lib/probDrills";
import {
  buildOtExamConfig,
  buildQuantTrackConfig,
  buildSpacedReviewConfig,
  computeFatigueSummary,
  computeMinuteSplits,
  evaluateIndustryBenchmark,
  evaluateQuantAnswer,
  generateQuantOrStandardProblem,
  getOtExamMeta,
  getQuantTrackMeta,
  OT_EXAM_PRESETS,
  QUANT_TRACKS,
  summarizeSpacedDeck,
} from "@/lib/quantDrills";
import { api } from "@/lib/client/api";
import { createClientSessionId } from "@/lib/client/sessionPayload";
import {
  getSpeechRecognitionCtor,
  hasSpeechSynthesis,
  isIosDevice,
  playCue,
  setAudioSessionType,
  speakMathPrompt,
  stopSpeaking,
  triggerHaptic,
  unlockAudioAndSpeechOnGesture,
  type SpeechRecognitionLike,
} from "@/lib/client/audioEngine";
import { CustomRangeModal } from "./CustomRangeModal";

interface LocalAttempt {
  seq: number;
  op: Operation;
  a: number;
  b: number;
  correctAnswer: number;
  userAnswer: number | null;
  rawInput: string;
  status: AttemptStatus;
  mode: TrainingMode;
  reactionMs: number;
  processingMs: number | null;
  firstKeystrokeMs: number | null;
  backspaceCount: number;
  isSlow: boolean;
  patternTag: string;
  trickSummary: string;
  promptText: string;
  expectedDisplay: string;
  answerKind: AnswerKind;
  elapsedAtSec: number;
  srKey: string;
  trickOverride: TrickAnalysis | null;
}

interface TrainArenaProps {
  config: DrillConfig;
  onChangeConfig: React.Dispatch<React.SetStateAction<DrillConfig>>;
  settings: PublicSettings;
  overview?: OverviewStats | null;
  spacedCards?: SpacedCard[];
  weaknessWeights: Record<Operation, number>;
  onSessionSaved: (session: SessionRecord, attempts: AttemptRecord[]) => void;
  /** The save failed after the user left the debrief, so its Retry button is gone too. */
  onSaveLost: (payload: SaveSessionInput, reason: string) => void;
  onOpenMistakes: (sessionId?: string) => void;
  onAskCoachAboutAttempt: (attemptId: string) => void;
  onStartMistakeReplay?: () => Promise<void> | void;
  onStartPatternFocus?: (patternTag: string, op: Operation) => void;
  onToggleTimingBar?: (show: boolean) => void;
  onActiveChange?: (active: boolean) => void;
  announce: (message: string) => void;
}

type DrillPhase = "setup" | "running" | "summary";
type TargetFilter = "all" | "speed" | "accuracy" | "voice";
type SetupTabId = "classic" | "ot_exams" | "quant_tracks" | "prob_ev" | "spaced";

const SETUP_TABS: Array<{ id: SetupTabId; label: string }> = [
  { id: "classic", label: "Arithmetic" },
  { id: "ot_exams", label: "OT Exams" },
  { id: "quant_tracks", label: "Quant Tracks" },
  { id: "prob_ev", label: "Probability & EV" },
  { id: "spaced", label: "Spaced Review" },
];

export function TrainArena({
  config,
  onChangeConfig,
  settings,
  overview,
  spacedCards = [],
  weaknessWeights,
  onSessionSaved,
  onSaveLost,
  onOpenMistakes,
  onAskCoachAboutAttempt,
  onStartMistakeReplay,
  onStartPatternFocus,
  onToggleTimingBar,
  onActiveChange,
  announce,
}: TrainArenaProps) {
  const setupUid = useId();
  const [setupTab, setSetupTab] = useState<SetupTabId>("classic");
  const setupTablistRef = useRef<HTMLDivElement>(null);
  const setupTabRefs = useRef<Partial<Record<SetupTabId, HTMLButtonElement | null>>>({});

  const [phase, setPhase] = useState<DrillPhase>("setup");
  const [rangeModalOpen, setRangeModalOpen] = useState(false);
  const [perQuestionTimeoutSec, setPerQuestionTimeoutSec] = useState<number>(0);
  const [showKeypad, setShowKeypad] = useState(true);
  const [isCoarsePointer, setIsCoarsePointer] = useState(false);

  const [currentProblem, setCurrentProblem] = useState<MathProblem | null>(null);
  const [inputVal, setInputVal] = useState("");
  const [attempts, setAttempts] = useState<LocalAttempt[]>([]);
  const [streak, setStreak] = useState(0);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [problemElapsedMs, setProblemElapsedMs] = useState(0);
  const [feedback, setFeedback] = useState<{
    kind: "ok" | "warn" | "err";
    text: string;
  } | null>(null);

  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [testingVoice, setTestingVoice] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");
  const [peekVisual, setPeekVisual] = useState(false);

  const [savedSession, setSavedSession] = useState<SessionRecord | null>(null);
  const [savedAttempts, setSavedAttempts] = useState<AttemptRecord[]>([]);
  const [savingError, setSavingError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [pressedKey, setPressedKey] = useState<string | null>(null);
  const [inputPulse, setInputPulse] = useState<{
    kind: "type" | "erase" | "reject";
    seq: number;
  } | null>(null);
  const [stageFlash, setStageFlash] = useState<{
    kind: "ok" | "warn" | "err" | "skip";
    seq: number;
  } | null>(null);
  const [keyHint, setKeyHint] = useState<string | null>(null);
  const [targetFilter, setTargetFilter] = useState<TargetFilter>("all");
  const [loadingReplay, setLoadingReplay] = useState(false);
  const [chainVisibleCount, setChainVisibleCount] = useState(0);
  const [otResponseFormat, setOtResponseFormat] = useState<ResponseFormat>("mcq");
  const [otStrictMode, setOtStrictMode] = useState(true);
  const [probDifficulty, setProbDifficulty] = useState<ProbDifficulty>("desk");
  const [probResponseFormat, setProbResponseFormat] = useState<ResponseFormat>("numeric");
  const [probTimedSprint, setProbTimedSprint] = useState(false);
  const [probStrictMode, setProbStrictMode] = useState(false);
  const [probCategoryFilter, setProbCategoryFilter] = useState<ProbCategory>("all");

  const inputRef = useRef<HTMLInputElement>(null);
  const isCoarsePointerRef = useRef(false);
  const problemStartRef = useRef<number>(0);
  const firstKeystrokeRef = useRef<number | null>(null);
  const backspaceCountRef = useRef<number>(0);
  const seedIndexRef = useRef<number>(0);
  const speechEndRef = useRef<number | null>(null);
  const sessionStartRef = useRef<number>(0);
  const isSpeakingRef = useRef(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const phaseRef = useRef<DrillPhase>("setup");
  const currentProblemRef = useRef<MathProblem | null>(null);
  const attemptsRef = useRef<LocalAttempt[]>([]);
  // The finished drill this debrief is saving; null once another drill starts.
  const sessionPayloadRef = useRef<SaveSessionInput | null>(null);
  const mountedRef = useRef(false);
  const cancelSpeakRef = useRef<(() => void) | null>(null);
  const cancelTestVoiceRef = useRef<(() => void) | null>(null);
  const pressedTimerRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<number | null>(null);
  const flashTimerRef = useRef<number | null>(null);
  const hintTimerRef = useRef<number | null>(null);
  const chainTimerRef = useRef<number | null>(null);

  const clearUiTimers = useCallback(() => {
    if (pressedTimerRef.current !== null) window.clearTimeout(pressedTimerRef.current);
    if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current);
    if (chainTimerRef.current !== null) window.clearInterval(chainTimerRef.current);
    pressedTimerRef.current = null;
    pulseTimerRef.current = null;
    flashTimerRef.current = null;
    hintTimerRef.current = null;
    chainTimerRef.current = null;
  }, []);

  const flashPressedKey = useCallback((key: string) => {
    if (pressedTimerRef.current !== null) window.clearTimeout(pressedTimerRef.current);
    setPressedKey(key);
    pressedTimerRef.current = window.setTimeout(() => {
      setPressedKey(null);
      pressedTimerRef.current = null;
    }, 130);
  }, []);

  const triggerInputPulse = useCallback((kind: "type" | "erase" | "reject") => {
    if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
    setInputPulse((prev) => ({ kind, seq: (prev?.seq ?? 0) + 1 }));
    pulseTimerRef.current = window.setTimeout(() => {
      setInputPulse(null);
      pulseTimerRef.current = null;
    }, 170);
  }, []);

  const triggerStageFlash = useCallback((kind: "ok" | "warn" | "err" | "skip") => {
    if (flashTimerRef.current !== null) window.clearTimeout(flashTimerRef.current);
    setStageFlash((prev) => ({ kind, seq: (prev?.seq ?? 0) + 1 }));
    flashTimerRef.current = window.setTimeout(() => {
      setStageFlash(null);
      flashTimerRef.current = null;
    }, 420);
  }, []);

  const showKeyHint = useCallback((msg: string) => {
    if (hintTimerRef.current !== null) window.clearTimeout(hintTimerRef.current);
    setKeyHint(msg);
    hintTimerRef.current = window.setTimeout(() => {
      setKeyHint(null);
      hintTimerRef.current = null;
    }, 1050);
  }, []);

  const triggerReject = useCallback(
    (msg: string) => {
      playCue("reject", settings.soundEnabled);
      triggerHaptic([12, 24, 12]);
      triggerInputPulse("reject");
      showKeyHint(msg);
    },
    [settings.soundEnabled, showKeyHint, triggerInputPulse],
  );

  useEffect(() => {
    phaseRef.current = phase;
    currentProblemRef.current = currentProblem;
    attemptsRef.current = attempts;
  }, [attempts, currentProblem, phase]);

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const mq = window.matchMedia("(pointer: coarse)");
    const syncPointer = () => {
      isCoarsePointerRef.current = mq.matches;
      setIsCoarsePointer(mq.matches);
    };
    syncPointer();
    mq.addEventListener("change", syncPointer);
    return () => mq.removeEventListener("change", syncPointer);
  }, []);

  useEffect(() => {
    onActiveChange?.(phase === "running");
    return () => onActiveChange?.(false);
  }, [onActiveChange, phase]);

  const focusIfHardwareKeyboard = useCallback(() => {
    if (isCoarsePointerRef.current) {
      return;
    }
    inputRef.current?.focus();
  }, []);

  const speechRecSupported = useMemo(() => Boolean(getSpeechRecognitionCtor()), []);
  const ttsSupported = useMemo(() => hasSpeechSynthesis(), []);

  const unlockForVoice = useCallback(() => {
    unlockAudioAndSpeechOnGesture({
      primeSpeech: settings.cloudTtsEnabled || isIosDevice(),
    });
  }, [settings.cloudTtsEnabled]);

  const stopRecognition = useCallback(() => {
    const rec = recognitionRef.current;
    if (rec) {
      recognitionRef.current = null;
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        // ignore abort
      }
    }
    setIsListening(false);
    setAudioSessionType("playback");
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const saveFinishedDrill = useCallback(
    async (payload: SaveSessionInput) => {
      // False once another drill has started: that drill now owns the save state.
      const isCurrent = () => sessionPayloadRef.current === payload;
      setIsSaving(true);
      try {
        const res = await api.saveSession(payload);
        onSessionSaved(res.session, res.attempts);
        if (!isCurrent()) return;
        setSavedSession(res.session);
        setSavedAttempts(res.attempts);
        setSavingError(null);
        announce(
          `Session finished: ${res.session.correctCount} of ${res.session.totalAttempts} correct, ${res.session.ppm} problems per minute.`,
        );
      } catch (err) {
        const reason =
          err instanceof Error ? err.message : "Could not save session";
        const debriefOnScreen =
          isCurrent() && mountedRef.current && phaseRef.current === "summary";
        if (debriefOnScreen) {
          announce(`Drill not saved: ${reason}`);
          setSavingError(reason);
        } else {
          onSaveLost(payload, reason);
        }
      } finally {
        if (isCurrent()) setIsSaving(false);
      }
    },
    [announce, onSaveLost, onSessionSaved],
  );

  const finishSession = useCallback(
    async (finalAttempts: LocalAttempt[]) => {
      if (phaseRef.current !== "running") return;
      phaseRef.current = "summary";
      setPhase("summary");
      stopSpeaking();
      cancelSpeakRef.current?.();
      cancelSpeakRef.current = null;
      stopRecognition();
      clearUiTimers();
      setPressedKey(null);
      setInputPulse(null);
      setStageFlash(null);
      setKeyHint(null);

      const totalElapsed = Math.max(
        1000,
        Math.round(performance.now() - sessionStartRef.current),
      );
      setElapsedMs(totalElapsed);

      if (finalAttempts.length === 0) {
        setSavedSession(null);
        setSavedAttempts([]);
        setPhase("setup");
        phaseRef.current = "setup";
        announce("Session canceled.");
        return;
      }

      setSavingError(null);
      const minuteSplits = computeMinuteSplits(finalAttempts, totalElapsed);
      let netScore: number | null = null;
      let passed: boolean | null = null;
      if (config.examRule) {
        const rule = config.examRule;
        const rawScore = finalAttempts.reduce((sum, a) => {
          if (a.status === "correct") return sum + rule.correctPts;
          if (a.status === "wrong") return sum + rule.wrongPts;
          return sum + rule.skipPts;
        }, 0);
        netScore = Number(rawScore.toFixed(2));
        passed = netScore >= rule.passTarget;
      }

      const payload: SaveSessionInput = {
        clientSessionId: createClientSessionId(),
        mode: config.mode,
        preset: config.targetedDrillId
          ? `targeted_${config.targetedDrillId}`
          : config.preset,
        format: config.format,
        submissionMode: config.submissionMode,
        durationLimitSec: config.format === "timed" ? config.durationSec : null,
        questionLimit: config.format === "fixed" ? config.questionCount : null,
        targetMs: config.targetMs,
        operations: config.operations,
        allowNegative: canConfigProduceNegative(config),
        elapsedMs: totalElapsed,
        netScore,
        scoringRule: config.examRule?.label ?? null,
        passTarget: config.examRule?.passTarget ?? null,
        passed,
        responseFormat: config.responseFormat ?? "numeric",
        minuteSplits,
        attempts: finalAttempts.map((a) => ({
          seq: a.seq,
          op: a.op,
          a: a.a,
          b: a.b,
          userAnswer: a.userAnswer,
          rawInput: a.rawInput,
          status: a.status,
          mode: a.mode,
          reactionMs: a.reactionMs,
          processingMs: a.processingMs,
          firstKeystrokeMs: a.firstKeystrokeMs,
          backspaceCount: a.backspaceCount,
          promptText: a.promptText,
          expectedDisplay: a.expectedDisplay,
          correctAnswerOverride: a.correctAnswer,
          answerKind: a.answerKind,
          patternTagOverride: a.patternTag,
          trickSummaryOverride: a.trickSummary,
          elapsedAtSec: a.elapsedAtSec,
          srKey: a.srKey,
        })),
      };
      sessionPayloadRef.current = payload;
      await saveFinishedDrill(payload);
    },
    [announce, clearUiTimers, config, saveFinishedDrill, stopRecognition],
  );

  const startHandsFreeMic = useCallback(
    (
      onParsedNumber: (val: number, rawTranscript: string) => void,
      onCmd: (cmd: "skip" | "repeat" | "stop") => void,
    ) => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setMicError(
          "SpeechRecognition is unavailable in this browser; keyboard/keypad stays active.",
        );
        return;
      }
      stopRecognition();
      setMicError(null);

      try {
        const rec = new Ctor();
        rec.lang = "en-US";
        rec.continuous = true;
        rec.interimResults = true;
        rec.maxAlternatives = 3;

        rec.onresult = (ev) => {
          if (phaseRef.current !== "running" || isSpeakingRef.current) return;
          let interim = "";
          for (let i = ev.resultIndex; i < ev.results.length; i += 1) {
            const res = ev.results[i];
            const transcript = res[0]?.transcript ?? "";
            if (res.isFinal) {
              setLiveTranscript(transcript);
              let handled = false;
              for (let altIdx = 0; altIdx < res.length; altIdx += 1) {
                const altText = res[altIdx]?.transcript ?? "";
                const parsed = parseSpokenTranscript(altText);
                if (parsed.kind === "number") {
                  onParsedNumber(parsed.value, altText);
                  handled = true;
                  break;
                }
                if (parsed.kind === "command") {
                  onCmd(parsed.command);
                  handled = true;
                  break;
                }
              }
              if (!handled) {
                setLiveTranscript(`Heard "${transcript.trim()}" — say integer or type`);
              }
            } else {
              interim += transcript;
            }
          }
          if (interim) setLiveTranscript(interim);
        };

        rec.onerror = (ev) => {
          if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
            setMicError("Microphone permission denied. Keyboard entry stays active.");
            setIsListening(false);
          } else if (ev.error !== "no-speech" && ev.error !== "aborted") {
            setMicError(`Mic status: ${ev.error}. Keyboard entry stays active.`);
          }
        };

        rec.onend = () => {
          if (
            phaseRef.current === "running" &&
            config.mode === "voice_handsfree" &&
            !isSpeakingRef.current &&
            recognitionRef.current === rec
          ) {
            try {
              rec.start();
            } catch {
              setIsListening(false);
            }
          } else {
            setIsListening(false);
          }
        };

        setAudioSessionType("play-and-record");
        recognitionRef.current = rec;
        rec.start();
        setIsListening(true);
      } catch {
        setMicError("Could not start microphone. Keyboard entry stays active.");
      }
    },
    [config.mode, stopRecognition],
  );

  const submitAttemptRef = useRef<
    (status: AttemptStatus, userAnswer: number | null, rawInput: string) => void
  >(() => {});
  const replayAudioRef = useRef<() => void>(() => {});

  const dispatchProblem = useCallback(
    (excludeKey?: string, overrideConfig?: DrillConfig) => {
      const baseCfg = overrideConfig ?? config;
      const effectiveConfig: DrillConfig =
        baseCfg.preset === "weakness_drill"
          ? { ...baseCfg, operationWeights: weaknessWeights }
          : baseCfg;
      const seedIndex = seedIndexRef.current;
      seedIndexRef.current += 1;
      const next = generateQuantOrStandardProblem(effectiveConfig, excludeKey, {
        seedIndex,
      });
      setCurrentProblem(next);
      currentProblemRef.current = next;
      setInputVal("");
      setPeekVisual(false);
      setLiveTranscript("");
      setAudioError(null);
      setKeyHint(null);
      setProblemElapsedMs(0);
      problemStartRef.current = performance.now();
      firstKeystrokeRef.current = null;
      backspaceCountRef.current = 0;
      speechEndRef.current = null;

      if (chainTimerRef.current !== null) {
        window.clearInterval(chainTimerRef.current);
        chainTimerRef.current = null;
      }
      if (next.chainSteps && next.chainSteps.length > 0 && effectiveConfig.mode === "visual") {
        setChainVisibleCount(1);
        let stepIdx = 1;
        const totalSteps = next.chainSteps.length;
        chainTimerRef.current = window.setInterval(() => {
          stepIdx += 1;
          setChainVisibleCount(stepIdx);
          if (stepIdx >= totalSteps && chainTimerRef.current !== null) {
            window.clearInterval(chainTimerRef.current);
            chainTimerRef.current = null;
          }
        }, 1150);
      } else {
        setChainVisibleCount(next.chainSteps?.length ?? 0);
      }

      if (effectiveConfig.mode !== "visual") {
        cancelSpeakRef.current?.();
        isSpeakingRef.current = true;
        setIsSpeaking(true);
        if (recognitionRef.current) stopRecognition();

        cancelSpeakRef.current = speakMathPrompt({
          text: next.spokenText,
          rate: effectiveConfig.speechRate,
          voiceName: settings.voiceName,
          cloudTtsEnabled: settings.cloudTtsEnabled,
          onStart: () => {
            setAudioError(null);
            isSpeakingRef.current = true;
            setIsSpeaking(true);
          },
          onEnd: () => {
            isSpeakingRef.current = false;
            setIsSpeaking(false);
            speechEndRef.current = performance.now();
            if (phaseRef.current === "running" && effectiveConfig.mode === "voice_handsfree") {
              startHandsFreeMic(
                (val, raw) =>
                  submitAttemptRef.current(
                    val === next.answer ? "correct" : "wrong",
                    val,
                    raw,
                  ),
                (cmd) => {
                  if (cmd === "skip") {
                    submitAttemptRef.current("skipped", null, "[voice skip]");
                  } else if (cmd === "repeat") {
                    replayAudioRef.current();
                  } else if (cmd === "stop") {
                    void finishSession(attemptsRef.current);
                  }
                },
              );
            }
          },
          onError: (msg) => {
            setAudioError(msg);
          },
        });
      }

      requestAnimationFrame(() => {
        focusIfHardwareKeyboard();
      });
    },
    [
      config,
      finishSession,
      focusIfHardwareKeyboard,
      settings.cloudTtsEnabled,
      settings.voiceName,
      startHandsFreeMic,
      stopRecognition,
      weaknessWeights,
    ],
  );

  const replayAudio = useCallback(() => {
    const prob = currentProblemRef.current;
    if (!prob || phaseRef.current !== "running") return;
    unlockForVoice();
    setAudioError(null);
    cancelSpeakRef.current?.();
    isSpeakingRef.current = true;
    setIsSpeaking(true);
    if (recognitionRef.current) stopRecognition();

    cancelSpeakRef.current = speakMathPrompt({
      text: prob.spokenText,
      rate: config.speechRate,
      voiceName: settings.voiceName,
      cloudTtsEnabled: settings.cloudTtsEnabled,
      onStart: () => {
        setAudioError(null);
        isSpeakingRef.current = true;
        setIsSpeaking(true);
      },
      onEnd: () => {
        isSpeakingRef.current = false;
        setIsSpeaking(false);
        if (speechEndRef.current === null) {
          speechEndRef.current = performance.now();
        }
        if (phaseRef.current === "running" && config.mode === "voice_handsfree") {
          startHandsFreeMic(
            (val, raw) =>
              submitAttemptRef.current(
                val === prob.answer ? "correct" : "wrong",
                val,
                raw,
              ),
            (cmd) => {
              if (cmd === "skip") {
                submitAttemptRef.current("skipped", null, "[voice skip]");
              } else if (cmd === "repeat") {
                replayAudioRef.current();
              } else if (cmd === "stop") {
                void finishSession(attemptsRef.current);
              }
            },
          );
        }
      },
      onError: (msg) => {
        setAudioError(msg);
      },
    });
    focusIfHardwareKeyboard();
  }, [
    config.mode,
    config.speechRate,
    finishSession,
    focusIfHardwareKeyboard,
    settings.cloudTtsEnabled,
    settings.voiceName,
    startHandsFreeMic,
    stopRecognition,
    unlockForVoice,
  ]);

  useEffect(() => {
    replayAudioRef.current = replayAudio;
  }, [replayAudio]);

  const submitAttempt = useCallback(
    (status: AttemptStatus, userAnswer: number | null, rawInput: string) => {
      const prob = currentProblemRef.current;
      if (!prob || phaseRef.current !== "running") return;

      if (config.mode !== "visual") {
        unlockForVoice();
      }

      const now = performance.now();
      const reactionMs = Math.max(60, Math.round(now - problemStartRef.current));
      const elapsedAtSec = Number(
        (Math.max(0, now - sessionStartRef.current) / 1000).toFixed(2),
      );
      const processingMs =
        config.mode !== "visual" && speechEndRef.current !== null
          ? Math.max(50, Math.round(now - speechEndRef.current))
          : null;
      const firstKeystrokeMs =
        firstKeystrokeRef.current !== null
          ? Math.max(40, Math.min(reactionMs, Math.round(firstKeystrokeRef.current - problemStartRef.current)))
          : null;
      const backspaceCount = backspaceCountRef.current;

      const resolvedStatus: AttemptStatus =
        status === "skipped" || status === "timeout"
          ? status
          : status === "correct" || userAnswer === prob.answer
            ? "correct"
            : "wrong";

      const isSlow = resolvedStatus === "correct" && reactionMs > config.targetMs;
      const trick =
        prob.trickOverride ??
        analyzeProblemTrick(prob.op, prob.a, prob.b, prob.answer);
      const expectedDisplay = prob.answerDisplay ?? String(prob.answer);

      const entry: LocalAttempt = {
        seq: attemptsRef.current.length + 1,
        op: prob.op,
        a: prob.a,
        b: prob.b,
        correctAnswer: prob.answer,
        userAnswer,
        rawInput,
        status: resolvedStatus,
        mode: config.mode,
        reactionMs,
        processingMs,
        firstKeystrokeMs,
        backspaceCount,
        isSlow,
        patternTag: prob.patternTag,
        trickSummary: trick.summary,
        promptText: prob.displayText,
        expectedDisplay,
        answerKind: prob.answerKind ?? "integer",
        elapsedAtSec,
        srKey: prob.srKey ?? `${prob.op}:${prob.a}:${prob.b}`,
        trickOverride: prob.trickOverride ?? null,
      };

      const nextAttempts = [...attemptsRef.current, entry];
      attemptsRef.current = nextAttempts;
      setAttempts(nextAttempts);

      const thinkLabel =
        firstKeystrokeMs !== null
          ? ` (${(firstKeystrokeMs / 1000).toFixed(2)}s think · ${((reactionMs - firstKeystrokeMs) / 1000).toFixed(2)}s type)`
          : "";
      const strictExamHide = Boolean(config.examRule?.strictHideAnswer);

      if (resolvedStatus === "correct") {
        const nextStreak = streak + 1;
        playCue(
          strictExamHide
            ? "key"
            : isSlow
              ? "slow"
              : nextStreak >= 5
                ? "hit_streak"
                : "hit",
          settings.soundEnabled,
        );
        triggerStageFlash(strictExamHide ? "ok" : isSlow ? "warn" : "ok");
        setStreak(nextStreak);
        setFeedback({
          kind: strictExamHide ? "ok" : isSlow ? "warn" : "ok",
          text: strictExamHide
            ? `Logged #${entry.seq} (${(reactionMs / 1000).toFixed(2)}s)`
            : isSlow
              ? `Correct ${(reactionMs / 1000).toFixed(2)}s — above ${(config.targetMs / 1000).toFixed(1)}s pace${thinkLabel}`
              : `Exact ${(reactionMs / 1000).toFixed(2)}s${thinkLabel}`,
        });
      } else if (resolvedStatus === "skipped") {
        playCue("skip", settings.soundEnabled);
        triggerStageFlash("skip");
        setStreak(0);
        setFeedback({
          kind: strictExamHide ? "warn" : "err",
          text: strictExamHide
            ? `Skipped #${entry.seq} (${config.examRule?.skipPts ?? 0} pts)`
            : `${prob.displayText} = ${expectedDisplay} (skipped)`,
        });
      } else {
        playCue(strictExamHide ? "skip" : "miss", settings.soundEnabled);
        triggerStageFlash("err");
        triggerHaptic([20, 30, 20]);
        setStreak(0);
        setFeedback({
          kind: "err",
          text: strictExamHide
            ? `Logged #${entry.seq} (${(reactionMs / 1000).toFixed(2)}s)`
            : `${prob.displayText} = ${expectedDisplay} (${resolvedStatus === "wrong" ? `entered ${rawInput || userAnswer || "—"}` : resolvedStatus})`,
        });
      }

      if (
        (config.format === "fixed" || config.examRule) &&
        nextAttempts.length >= config.questionCount
      ) {
        void finishSession(nextAttempts);
        return;
      }

      dispatchProblem(`${prob.op}:${prob.a}:${prob.b}`);
    },
    [
      config,
      dispatchProblem,
      finishSession,
      settings.soundEnabled,
      streak,
      triggerStageFlash,
      unlockForVoice,
    ],
  );

  useEffect(() => {
    submitAttemptRef.current = submitAttempt;
  }, [submitAttempt]);

  const handleTestVoice = useCallback(() => {
    cancelTestVoiceRef.current?.();
    cancelTestVoiceRef.current = null;
    unlockForVoice();
    setAudioError(null);
    setTestingVoice(true);
    cancelTestVoiceRef.current = speakMathPrompt({
      text: "56 times 23",
      rate: config.speechRate,
      voiceName: settings.voiceName,
      cloudTtsEnabled: settings.cloudTtsEnabled,
      onStart: () => {
        setAudioError(null);
        setTestingVoice(true);
      },
      onEnd: () => {
        setTestingVoice(false);
        cancelTestVoiceRef.current = null;
      },
      onError: (msg) => {
        setAudioError(msg);
        setTestingVoice(false);
      },
    });
  }, [
    config.speechRate,
    settings.cloudTtsEnabled,
    settings.voiceName,
    unlockForVoice,
  ]);

  const startSessionWithConfig = useCallback(
    (overrideCfg?: DrillConfig) => {
      const activeCfg = overrideCfg ?? config;
      if (activeCfg.operations.length === 0) return;
      cancelTestVoiceRef.current?.();
      cancelTestVoiceRef.current = null;
      setTestingVoice(false);
      if (activeCfg.mode !== "visual") {
        unlockForVoice();
      } else {
        unlockAudioAndSpeechOnGesture();
      }
      setAttempts([]);
      attemptsRef.current = [];
      seedIndexRef.current = 0;
      firstKeystrokeRef.current = null;
      backspaceCountRef.current = 0;
      clearUiTimers();
      setPressedKey(null);
      setInputPulse(null);
      setStageFlash(null);
      setKeyHint(null);
      setStreak(0);
      setFeedback(null);
      setSavedSession(null);
      setSavedAttempts([]);
      setSavingError(null);
      setIsSaving(false);
      sessionPayloadRef.current = null;
      setMicError(null);
      setAudioError(null);
      setElapsedMs(0);
      setProblemElapsedMs(0);

      sessionStartRef.current = performance.now();
      phaseRef.current = "running";
      setPhase("running");
      announce("Drill started.");
      dispatchProblem(undefined, activeCfg);
    },
    [announce, clearUiTimers, config, dispatchProblem, unlockForVoice],
  );

  const startSession = useCallback(() => {
    startSessionWithConfig();
  }, [startSessionWithConfig]);

  useEffect(() => {
    if (phase !== "running") return;
    const id = window.setInterval(() => {
      const now = performance.now();
      const total = Math.round(now - sessionStartRef.current);
      const probMs = Math.round(now - problemStartRef.current);
      setElapsedMs(total);
      setProblemElapsedMs(probMs);

      if (config.format === "timed" && total >= config.durationSec * 1000) {
        void finishSession(attemptsRef.current);
        return;
      }

      if (perQuestionTimeoutSec > 0 && probMs >= perQuestionTimeoutSec * 1000) {
        submitAttemptRef.current("timeout", null, "[timeout]");
      }
    }, 80);

    return () => window.clearInterval(id);
  }, [config.durationSec, config.format, finishSession, perQuestionTimeoutSec, phase]);

  useEffect(() => {
    return () => {
      clearUiTimers();
      stopSpeaking();
      cancelSpeakRef.current?.();
      cancelTestVoiceRef.current?.();
      stopRecognition();
    };
  }, [clearUiTimers, stopRecognition]);

  const allowNegative = useMemo(() => canConfigProduceNegative(config), [config]);
  const filteredTargetedDrills = useMemo(
    () =>
      targetFilter === "all"
        ? TARGETED_DRILLS
        : TARGETED_DRILLS.filter((d) => d.category === targetFilter),
    [targetFilter],
  );
  const filteredProbDrills = useMemo(
    () =>
      probCategoryFilter === "all"
        ? PROB_DRILLS
        : PROB_DRILLS.filter(
            (d) => d.category === probCategoryFilter || d.category === "mixed",
          ),
    [probCategoryFilter],
  );

  const isComparisonStage =
    phase === "running" && currentProblem?.answerKind === "comparison";
  const isMcqStage =
    phase === "running" &&
    !isComparisonStage &&
    config.responseFormat === "mcq" &&
    Boolean(currentProblem?.mcqOptions?.length);
  const allowDecimal =
    currentProblem?.answerKind === "decimal" ||
    currentProblem?.answerKind === "estimate" ||
    currentProblem?.answerKind === "fraction" ||
    currentProblem?.answerKind === "probability";
  const allowSlash =
    currentProblem?.answerKind === "fraction" ||
    currentProblem?.answerKind === "probability";
  const allowPctKey = currentProblem?.answerKind === "probability";
  const problemAllowsNegative =
    currentProblem?.answerKind === "probability" ? false : allowNegative;

  useEffect(() => {
    if (phase !== "running" || (!isMcqStage && !isComparisonStage)) return;
    const onGlobalKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const prob = currentProblemRef.current;
      if (!prob) return;

      if (e.key === " " || e.key.toLowerCase() === "s") {
        e.preventDefault();
        flashPressedKey("Skip");
        submitAttemptRef.current("skipped", null, "[skipped]");
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        void finishSession(attemptsRef.current);
        return;
      }

      if (isComparisonStage) {
        let sym: "<" | "=" | ">" | null = null;
        if (e.key === "1" || e.key === "<" || e.key === "ArrowLeft") sym = "<";
        else if (e.key === "2" || e.key === "=") sym = "=";
        else if (e.key === "3" || e.key === ">" || e.key === "ArrowRight") sym = ">";
        if (sym) {
          e.preventDefault();
          flashPressedKey(`cmp-${sym}`);
          const res = evaluateQuantAnswer(prob, sym);
          submitAttemptRef.current(
            res.isCorrect ? "correct" : "wrong",
            res.numericValue,
            sym,
          );
        }
        return;
      }

      if (isMcqStage && prob.mcqOptions) {
        const idxMap: Record<string, number> = {
          "1": 0,
          "2": 1,
          "3": 2,
          "4": 3,
          a: 0,
          b: 1,
          c: 2,
          d: 3,
        };
        const idx = idxMap[e.key.toLowerCase()];
        if (idx !== undefined && prob.mcqOptions[idx]) {
          e.preventDefault();
          const opt = prob.mcqOptions[idx];
          flashPressedKey(`mcq-${idx}`);
          const evalRes = evaluateQuantAnswer(prob, opt.value);
          submitAttemptRef.current(
            opt.isCorrect ? "correct" : "wrong",
            evalRes.numericValue,
            opt.label,
          );
        }
      }
    };
    window.addEventListener("keydown", onGlobalKey);
    return () => window.removeEventListener("keydown", onGlobalKey);
  }, [finishSession, flashPressedKey, isComparisonStage, isMcqStage, phase]);

  // Setup tabs scroll-fade IntersectionObserver fallback (Modern Web Guidance `tabs`)
  useEffect(() => {
    const scroller = setupTablistRef.current;
    if (!scroller) return;
    if (
      typeof CSS !== "undefined" &&
      CSS.supports("animation-timeline", "scroll()")
    ) {
      return;
    }
    const first = scroller.firstElementChild;
    const last = scroller.lastElementChild;
    if (!first || !last) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, intersectionRatio } of entries) {
          if (target === first) {
            scroller.classList.toggle("more-start", intersectionRatio < 1);
          } else if (target === last) {
            scroller.classList.toggle("more-end", intersectionRatio < 1);
          }
        }
      },
      { root: scroller, threshold: 1, rootMargin: "1px" },
    );
    observer.observe(first);
    observer.observe(last);
    return () => observer.disconnect();
  }, [phase]);

  const handleSetupTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const focusedIdx = SETUP_TABS.findIndex(
      (t) => setupTabRefs.current[t.id] === document.activeElement,
    );
    const startIdx =
      focusedIdx >= 0 ? focusedIdx : SETUP_TABS.findIndex((t) => t.id === setupTab);
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (startIdx + 1) % SETUP_TABS.length;
    else if (e.key === "ArrowLeft") {
      nextIdx = (startIdx - 1 + SETUP_TABS.length) % SETUP_TABS.length;
    } else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = SETUP_TABS.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      const targetTab = SETUP_TABS[nextIdx].id;
      setSetupTab(targetTab);
      setupTabRefs.current[targetTab]?.focus();
    }
  };

  const handleInputChange = (
    raw: string,
    source: "keyboard" | "keypad" = "keyboard",
  ) => {
    const prob = currentProblem;
    const allowDec =
      prob?.answerKind === "decimal" ||
      prob?.answerKind === "estimate" ||
      prob?.answerKind === "fraction" ||
      prob?.answerKind === "probability";
    const allowSl =
      prob?.answerKind === "fraction" || prob?.answerKind === "probability";
    const allowPct = prob?.answerKind === "probability";
    const canNeg = prob?.answerKind === "probability" ? false : allowNegative;

    let sanitized = raw;
    if (allowSl) {
      sanitized = sanitized.replace(
        allowPct ? /(?!^-)[^0-9./%]/g : /(?!^-)[^0-9./]/g,
        "",
      );
      const pctSuffix = allowPct && sanitized.endsWith("%") ? "%" : "";
      sanitized = sanitized.replace(/%/g, "") + pctSuffix;
      const slashParts = sanitized.split("/");
      if (slashParts.length > 2) {
        sanitized = `${slashParts[0]}/${slashParts.slice(1).join("")}`;
      }
    } else if (allowDec) {
      sanitized = sanitized.replace(/(?!^-)[^0-9.]/g, "");
      const dotParts = sanitized.split(".");
      if (dotParts.length > 2) {
        sanitized = `${dotParts[0]}.${dotParts.slice(1).join("")}`;
      }
    } else {
      sanitized = sanitized.replace(/(?!^-)[^0-9]/g, "");
    }
    if (!canNeg) {
      sanitized = sanitized.replace(/-/g, "");
    }

    const prevVal = inputVal;
    const hadInvalidChars = raw !== "" && raw !== sanitized && sanitized === prevVal;

    setInputVal(sanitized);

    if (hadInvalidChars) {
      triggerReject(
        allowPct
          ? "Digits, /, . or % only"
          : allowSl
            ? "Digits, / or . only"
            : allowDec
              ? "Digits or . only"
              : canNeg
                ? "Digits or − only"
                : "Negatives disabled",
      );
      return;
    }

    if (!prob || phase !== "running") return;

    const isErase = sanitized.length < prevVal.length;
    const isAddChar = sanitized.length > prevVal.length;

    if (isAddChar && firstKeystrokeRef.current === null && sanitized !== "") {
      firstKeystrokeRef.current = performance.now();
    }
    if (isErase) {
      backspaceCountRef.current += 1;
    }

    const isPureIntegerMode = !prob.answerKind || prob.answerKind === "integer";
    const num =
      sanitized !== "" && sanitized !== "-" && sanitized !== "." && sanitized !== "-."
        ? Number.parseInt(sanitized, 10)
        : Number.NaN;
    const willAutoSubmit =
      isPureIntegerMode &&
      !Number.isNaN(num) &&
      ((config.submissionMode === "exact_auto" && num === prob.answer) ||
        (config.submissionMode === "length_auto" &&
          sanitized.length >= String(prob.answer).length));

    if (!willAutoSubmit) {
      if (isErase) {
        playCue("backspace", settings.soundEnabled);
        if (source === "keypad") triggerHaptic(6);
        triggerInputPulse("erase");
        setKeyHint(null);
      } else if (isAddChar || (sanitized !== prevVal && sanitized.startsWith("-"))) {
        playCue("key", settings.soundEnabled);
        if (source === "keypad") triggerHaptic(8);
        triggerInputPulse("type");
        setKeyHint(null);
      }
    }

    if (!isPureIntegerMode || sanitized === "" || sanitized === "-") return;
    if (Number.isNaN(num)) return;

    if (config.submissionMode === "exact_auto") {
      if (num === prob.answer) {
        submitAttempt("correct", num, sanitized);
      }
    } else if (config.submissionMode === "length_auto") {
      const targetStr = String(prob.answer);
      if (sanitized.length >= targetStr.length) {
        submitAttempt(num === prob.answer ? "correct" : "wrong", num, sanitized);
      }
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentProblem || phase !== "running") return;
    const res = evaluateQuantAnswer(currentProblem, inputVal);
    if (!res.valid) {
      triggerReject("Enter a valid number or fraction");
      return;
    }
    submitAttempt(
      res.isCorrect ? "correct" : "wrong",
      res.numericValue,
      res.normalizedInput,
    );
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (/^[0-9]$/.test(e.key)) {
      flashPressedKey(e.key);
      return;
    }

    if (e.key === ".") {
      if (!allowDecimal) {
        e.preventDefault();
        triggerReject("Integer answer only");
        return;
      }
      flashPressedKey(".");
      return;
    }

    if (e.key === "/") {
      if (!allowSlash) {
        e.preventDefault();
        triggerReject("Fractions not used here");
        return;
      }
      flashPressedKey("/");
      return;
    }

    if (e.key === "%") {
      if (!allowPctKey) {
        e.preventDefault();
        triggerReject("Percent not used here");
        return;
      }
      flashPressedKey("%");
      return;
    }

    if (e.key === "-") {
      e.preventDefault();
      flashPressedKey("-");
      if (!problemAllowsNegative) {
        triggerReject("Negatives disabled");
        return;
      }
      handleInputChange(
        inputVal.startsWith("-") ? inputVal.slice(1) : `-${inputVal}`,
        "keyboard",
      );
      return;
    }

    if (e.key === "Backspace") {
      flashPressedKey("⌫");
      return;
    }

    if (e.key === "Delete" || e.key.toLowerCase() === "c") {
      e.preventDefault();
      flashPressedKey("Clear");
      if (inputVal.length > 0) {
        handleInputChange("", "keyboard");
      }
      return;
    }

    if (e.key === "Enter") {
      flashPressedKey("Enter");
      if (!evaluateQuantAnswer(currentProblem!, inputVal).valid) {
        e.preventDefault();
        triggerReject("Enter an answer first");
      }
      return;
    }

    if (e.key === " " || e.key.toLowerCase() === "s") {
      e.preventDefault();
      flashPressedKey("Skip");
      submitAttempt("skipped", null, inputVal || "[skipped]");
    } else if (e.key.toLowerCase() === "r" && config.mode !== "visual") {
      e.preventDefault();
      flashPressedKey("Repeat");
      replayAudio();
    } else if (e.key.toLowerCase() === "v" && (config.mode !== "visual" || currentProblem?.chainSteps)) {
      e.preventDefault();
      flashPressedKey("Peek");
      if (currentProblem?.chainSteps) {
        setChainVisibleCount(currentProblem.chainSteps.length);
      } else {
        setPeekVisual((v) => !v);
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      void finishSession(attemptsRef.current);
    } else if (e.key.length === 1) {
      e.preventDefault();
      triggerReject("Numbers only");
    }
  };

  const applyPreset = (presetId: Exclude<PresetId, "custom" | "targeted">) => {
    const meta = DRILL_PRESETS[presetId];
    onChangeConfig((prev) => ({
      ...structuredClone(meta.config),
      mode: prev.mode,
      blindVoiceMode: prev.blindVoiceMode,
      speechRate: prev.speechRate,
      targetMs: presetId === "desk_pro" ? settings.targetMs : meta.config.targetMs,
      targetedDrillId: null,
      targetedDrillLabel: null,
      targetPatternTag: null,
      seededProblems: undefined,
      seededSpacedCards: undefined,
      examRule: null,
      responseFormat: "numeric",
    }));
  };

  const applyTargetedDrill = (drillId: ClassicTargetedDrillId) => {
    onChangeConfig((prev) => ({
      ...buildTargetedDrillConfig(drillId, prev),
      examRule: null,
      responseFormat: prev.responseFormat ?? "numeric",
    }));
  };

  const applyOtExam = (examId: OtExamId) => {
    onChangeConfig((prev) =>
      buildOtExamConfig(examId, prev, {
        responseFormat: otResponseFormat,
        strictHideAnswer: otStrictMode,
      }),
    );
  };

  const applyQuantTrack = (trackId: Exclude<QuantTrackId, "spaced_review">) => {
    onChangeConfig((prev) => buildQuantTrackConfig(trackId, prev));
  };

  const applyProbDrill = (drillId: ProbDrillId) => {
    onChangeConfig((prev) =>
      buildProbDrillConfig(drillId, prev, {
        difficulty: probDifficulty,
        responseFormat: probResponseFormat,
        timedSprint: probTimedSprint,
        strictHideAnswer: probStrictMode,
      }),
    );
  };

  const clearTargetedDrill = () => {
    onChangeConfig((prev) => ({
      ...prev,
      preset: prev.preset === "targeted" ? "custom" : prev.preset,
      targetedDrillId: null,
      targetedDrillLabel: null,
      targetPatternTag: null,
      seededProblems: undefined,
      seededSpacedCards: undefined,
      examRule: null,
    }));
  };

  const toggleOp = (op: Operation) => {
    onChangeConfig((prev) => {
      const exists = prev.operations.includes(op);
      const nextOps = exists
        ? prev.operations.filter((x) => x !== op)
        : [...prev.operations, op];
      if (nextOps.length === 0) return prev;
      return {
        ...prev,
        preset: "custom",
        operations: nextOps,
        targetedDrillId: null,
        targetedDrillLabel: null,
        targetPatternTag: null,
        seededProblems: undefined,
      };
    });
  };

  const correctSoFar = attempts.filter((a) => a.status === "correct").length;
  const meanSoFarMs =
    attempts.length > 0
      ? Math.round(
          attempts.reduce((s, a) => s + a.reactionMs, 0) / attempts.length,
        )
      : 0;
  const ppmSoFar =
    elapsedMs > 1500 ? ((correctSoFar / elapsedMs) * 60_000).toFixed(1) : "0.0";
  const accuracySoFar =
    attempts.length > 0 ? Math.round((correctSoFar / attempts.length) * 100) : 100;

  const paceRatio = Math.min(1, problemElapsedMs / Math.max(500, config.targetMs));
  const paceClass =
    problemElapsedMs > config.targetMs
      ? "pace-fill is-over"
      : paceRatio > 0.72
        ? "pace-fill is-warn"
        : "pace-fill";

  if (phase === "running" && currentProblem) {
    const timeLabel =
      config.format === "timed"
        ? `${Math.max(0, Math.ceil((config.durationSec * 1000 - elapsedMs) / 1000))}s`
        : `${(elapsedMs / 1000).toFixed(1)}s`;
    const progressLabel =
      config.format === "fixed"
        ? `${attempts.length + 1} / ${config.questionCount}`
        : `#${attempts.length + 1}`;
    const showVisualEquation =
      config.mode === "visual" || !config.blindVoiceMode || peekVisual;
    const stageFlashClass = stageFlash ? ` flash-${stageFlash.kind}` : "";
    const inputPulseClass = inputPulse ? ` pulse-${inputPulse.kind}` : "";
    const expectedAnswerLen = String(currentProblem.answer).length;
    const examNetSoFar = config.examRule
      ? Number(
          attempts
            .reduce((sum, a) => {
              if (a.status === "correct") return sum + config.examRule!.correctPts;
              if (a.status === "wrong") return sum + config.examRule!.wrongPts;
              return sum + config.examRule!.skipPts;
            }, 0)
            .toFixed(2),
        )
      : null;

    return (
      <div className="stack-sm">
        <div className="drill-status-line">
          <span>
            {config.format === "timed" ? "Left" : "Time"}{" "}
            <strong>{timeLabel}</strong> · {progressLabel}
            {examNetSoFar !== null && config.examRule && (
              <>
                {" "}
                · Net{" "}
                <strong>
                  {examNetSoFar > 0 ? `+${examNetSoFar}` : examNetSoFar} /{" "}
                  {config.examRule.passTarget}
                </strong>
              </>
            )}
          </span>
          <span>
            Avg{" "}
            <strong>
              {meanSoFarMs > 0 ? `${(meanSoFarMs / 1000).toFixed(1)}s` : "—"}
            </strong>{" "}
            · <strong>{accuracySoFar}%</strong> · Streak{" "}
            <strong>{streak}</strong> · <strong>{ppmSoFar}</strong>/m
          </span>
        </div>

        {(config.examRule || config.format === "fixed") && (
          <progress
            className="exam-progress"
            value={Math.min(config.questionCount, attempts.length)}
            max={Math.max(1, config.questionCount)}
            aria-label="Session question progress"
          />
        )}

        <section
          className={`problem-card${stageFlashClass}`}
          aria-label="Active math problem"
        >
          <div className="stage-top-bar">
            <div className="badge-row">
              <span className="status-pill is-neutral">
                {config.mode === "visual" ? (
                  <>
                    <Eye size={14} aria-hidden="true" /> Visual
                  </>
                ) : config.mode === "voice_keys" ? (
                  <>
                    <Headphones size={14} aria-hidden="true" /> Audio (
                    {config.speechRate}×)
                  </>
                ) : (
                  <>
                    <Mic size={14} aria-hidden="true" /> Voice (
                    {config.speechRate}×)
                  </>
                )}
              </span>
              {config.targetedDrillLabel && (
                <span className="status-pill is-neutral">
                  Target: {config.targetedDrillLabel}
                </span>
              )}
            </div>

            <div className="toolbar">
              {config.mode !== "visual" && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm"
                    title="Repeat (R)"
                    onClick={replayAudio}
                  >
                    <Volume2 size={15} aria-hidden="true" /> Repeat
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    title="Toggle equation (V)"
                    onClick={() => {
                      setPeekVisual((v) => !v);
                      focusIfHardwareKeyboard();
                    }}
                  >
                    {peekVisual ? (
                      <>
                        <EyeOff size={15} aria-hidden="true" /> Hide
                      </>
                    ) : (
                      <>
                        <Eye size={15} aria-hidden="true" /> Peek
                      </>
                    )}
                  </button>
                </>
              )}
              <button
                type="button"
                className="btn btn-sm"
                title="Skip (Space)"
                onClick={() => submitAttempt("skipped", null, inputVal || "[skipped]")}
              >
                <SkipForward size={15} aria-hidden="true" /> Skip
              </button>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                title="End Drill (Esc)"
                onClick={() => void finishSession(attemptsRef.current)}
              >
                <Square size={14} aria-hidden="true" /> End Drill
              </button>
            </div>
          </div>

          {settings.showTimingBar && (
            <div className="pace-track" aria-hidden="true">
              <div
                className={paceClass}
                style={{ transform: `scaleX(${paceRatio.toFixed(3)})` }}
              />
            </div>
          )}

          {config.mode !== "visual" && (
            <div className="voice-stage-box">
              <span
                className={`voice-status-badge ${
                  isSpeaking || isListening ? "is-active" : ""
                }`}
              >
                {isSpeaking ? (
                  <>
                    <Volume2 size={15} aria-hidden="true" /> Speaking equation…
                  </>
                ) : config.mode === "voice_handsfree" ? (
                  isListening ? (
                    <>
                      <Mic size={15} aria-hidden="true" /> Listening for spoken
                      integer…
                    </>
                  ) : (
                    <>
                      <MicOff size={15} aria-hidden="true" /> Mic standby (type
                      or speak)
                    </>
                  )
                ) : (
                  <>
                    <Keyboard size={15} aria-hidden="true" /> Audio ready — type
                    integer answer
                  </>
                )}
              </span>

              {!ttsSupported && !settings.cloudTtsEnabled && (
                <p className="hint">
                  Speech synthesis unavailable in this browser; showing equation
                  automatically.
                </p>
              )}
              {audioError && <p className="hint">{audioError}</p>}
              {micError && <p className="hint">{micError}</p>}
              {liveTranscript && (
                <p className="hint mono" aria-live="polite">
                  Heard: &ldquo;{liveTranscript}&rdquo;
                </p>
              )}
            </div>
          )}

          {currentProblem.promptSubtitle && (
            <p className="prompt-subtitle">{currentProblem.promptSubtitle}</p>
          )}

          {showVisualEquation || (!ttsSupported && !settings.cloudTtsEnabled) ? (
            currentProblem.chainSteps ? (
              <div key={currentProblem.id} className="chain-stage">
                <div className="chain-steps-row" aria-live="polite">
                  {currentProblem.chainSteps
                    .slice(0, Math.max(1, chainVisibleCount))
                    .map((step, i) => (
                      <span
                        key={i}
                        className={`chain-step-chip mono${
                          i === Math.max(1, chainVisibleCount) - 1 ? " is-latest" : ""
                        }`}
                      >
                        {step}
                      </span>
                    ))}
                  {chainVisibleCount >= currentProblem.chainSteps.length && (
                    <span className="chain-step-chip mono is-latest">= ?</span>
                  )}
                </div>
                <progress
                  className="exam-progress"
                  value={Math.min(currentProblem.chainSteps.length, chainVisibleCount)}
                  max={currentProblem.chainSteps.length}
                  aria-label="Chained step progress"
                />
                {chainVisibleCount < currentProblem.chainSteps.length && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() =>
                      setChainVisibleCount(currentProblem.chainSteps!.length)
                    }
                  >
                    Reveal Full Chain (V)
                  </button>
                )}
              </div>
            ) : currentProblem.promptContext ? (
              <div key={currentProblem.id} className="prob-prompt-card is-entering">
                {currentProblem.promptCategory && (
                  <span className="status-pill is-neutral prob-category-pill">
                    {currentProblem.promptCategory}
                  </span>
                )}
                <p className="prob-context-text">{currentProblem.promptContext}</p>
                <div className="prob-ask-text mono">{currentProblem.displayText}</div>
              </div>
            ) : (
              <div
                key={currentProblem.id}
                className="equation-display is-entering"
              >
                {currentProblem.displayText}
              </div>
            )
          ) : (
            <div
              key={currentProblem.id}
              className="equation-display is-entering"
            >
              <span className="hint" style={{ fontSize: "1.05rem" }}>
                Blind Audio Active — tap <strong>Peek</strong> or press{" "}
                <strong>V</strong>
              </span>
            </div>
          )}

          {isComparisonStage ? (
            <div className="compare-grid" role="group" aria-label="Comparison choices">
              {(
                [
                  { sym: "<", label: "Left Smaller", keyHintLabel: "1 / <" },
                  { sym: "=", label: "Equal", keyHintLabel: "2 / =" },
                  { sym: ">", label: "Left Larger", keyHintLabel: "3 / >" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.sym}
                  type="button"
                  className={`compare-btn${pressedKey === `cmp-${opt.sym}` ? " is-pressed" : ""}`}
                  onPointerDown={() => flashPressedKey(`cmp-${opt.sym}`)}
                  onClick={() => {
                    const res = evaluateQuantAnswer(currentProblem, opt.sym);
                    submitAttempt(
                      res.isCorrect ? "correct" : "wrong",
                      res.numericValue,
                      opt.sym,
                    );
                  }}
                >
                  <span className="compare-sym mono">{opt.sym}</span>
                  <span className="hint">
                    {opt.label} (<kbd>{opt.keyHintLabel}</kbd>)
                  </span>
                </button>
              ))}
            </div>
          ) : isMcqStage && currentProblem.mcqOptions ? (
            <div className="mcq-grid" role="group" aria-label="Multiple choice answers">
              {currentProblem.mcqOptions.map((opt, idx) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`mcq-btn${pressedKey === `mcq-${idx}` ? " is-pressed" : ""}`}
                  onPointerDown={() => flashPressedKey(`mcq-${idx}`)}
                  onClick={() => {
                    const evalRes = evaluateQuantAnswer(currentProblem, opt.value);
                    submitAttempt(
                      opt.isCorrect ? "correct" : "wrong",
                      evalRes.numericValue,
                      opt.label,
                    );
                  }}
                >
                  <span className="mcq-key-badge mono">{idx + 1}</span>
                  <span className="mcq-label mono">{opt.label}</span>
                </button>
              ))}
            </div>
          ) : (
            <>
              <form
                id="drill-answer-form"
                className="answer-form"
                onSubmit={handleFormSubmit}
              >
                {problemAllowsNegative && (
                  <button
                    type="button"
                    className={`btn${pressedKey === "-" ? " is-pressed" : ""}`}
                    aria-label="Toggle negative sign"
                    style={{
                      minBlockSize: "56px",
                      minInlineSize: "50px",
                      fontSize: "1.25rem",
                      fontWeight: 700,
                    }}
                    onPointerDown={(e) => {
                      flashPressedKey("-");
                      if (showKeypad || isCoarsePointer) {
                        e.preventDefault();
                      }
                    }}
                    onClick={() => {
                      handleInputChange(
                        inputVal.startsWith("-") ? inputVal.slice(1) : `-${inputVal}`,
                        "keypad",
                      );
                      focusIfHardwareKeyboard();
                    }}
                  >
                    ±
                  </button>
                )}
                <label htmlFor="drill-answer-input" className="visually-hidden">
                  {allowPctKey
                    ? "Probability as fraction, decimal, or percent"
                    : allowSlash
                      ? "Fraction or decimal answer"
                      : allowDecimal
                        ? "Decimal answer"
                        : "Integer answer"}
                </label>
                <input
                  ref={inputRef}
                  id="drill-answer-input"
                  className={`answer-input${inputPulseClass}${stageFlash ? ` flash-${stageFlash.kind}` : ""}`}
                  type="text"
                  inputMode={
                    showKeypad ? "none" : allowSlash ? "text" : allowDecimal ? "decimal" : "numeric"
                  }
                  readOnly={showKeypad && isCoarsePointer}
                  pattern={
                    allowPctKey
                      ? "-?[0-9./]*%?"
                      : allowSlash
                        ? "-?[0-9./]*"
                        : allowDecimal
                          ? "-?[0-9.]*"
                          : "-?[0-9]*"
                  }
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  enterKeyHint="done"
                  value={inputVal}
                  onChange={(e) => handleInputChange(e.target.value, "keyboard")}
                  onKeyDown={handleInputKeyDown}
                  onFocus={(e) => {
                    if (showKeypad && isCoarsePointer) {
                      e.currentTarget.blur();
                    }
                  }}
                  placeholder={
                    allowPctKey
                      ? "e.g. 5/12 or 0.25"
                      : allowSlash
                        ? "e.g. 5/12"
                        : allowDecimal
                          ? "Decimal"
                          : config.submissionMode === "enter"
                            ? "Answer"
                            : "Type answer"
                  }
                />
                {(config.submissionMode === "enter" || allowDecimal) && !showKeypad && (
                  <button
                    type="submit"
                    className={`btn btn-primary${pressedKey === "Enter" ? " is-pressed" : ""}`}
                    style={{ minBlockSize: "56px" }}
                  >
                    Submit
                  </button>
                )}
              </form>

              {config.submissionMode === "length_auto" && !allowDecimal && (
                <div
                  className="digit-slots"
                  aria-hidden="true"
                  title="Auto-submits when all digit slots are filled"
                >
                  {Array.from({ length: expectedAnswerLen }).map((_, idx) => (
                    <span
                      key={idx}
                      className={`digit-slot${idx < inputVal.length ? " is-filled" : ""}`}
                    />
                  ))}
                </div>
              )}
            </>
          )}

          {keyHint && (
            <div className="key-hint-inline" role="status" aria-live="polite">
              {keyHint}
            </div>
          )}

          {!isMcqStage && !isComparisonStage && (
            <div className="badge-row">
              <button
                type="button"
                className="btn btn-sm"
                aria-expanded={showKeypad}
                onClick={() => {
                  const next = !showKeypad;
                  setShowKeypad(next);
                  if (next && isCoarsePointer) {
                    inputRef.current?.blur();
                  } else if (!isCoarsePointer) {
                    inputRef.current?.focus();
                  }
                }}
              >
                {showKeypad ? "Hide Keypad" : "Touch Keypad"}
              </button>
              <span className="hint">
                Pace target: {(config.targetMs / 1000).toFixed(1)}s · Current:{" "}
                <span className="mono">{(problemElapsedMs / 1000).toFixed(1)}s</span>
              </span>
            </div>
          )}

          {!isCoarsePointer && (
            <div className="keystroke-strip" aria-hidden="true">
              <span
                className={`kbd-pill${pressedKey === "Enter" ? " is-active" : ""}`}
              >
                <kbd>
                  {isMcqStage
                    ? "1–4"
                    : isComparisonStage
                      ? "1–3"
                      : config.submissionMode === "enter" || allowDecimal
                        ? "Enter"
                        : config.submissionMode === "exact_auto"
                          ? "Auto Exact"
                          : "Auto Len"}
                </kbd>{" "}
                Submit
              </span>
              {!isMcqStage && !isComparisonStage && (
                <span
                  className={`kbd-pill${pressedKey === "Clear" ? " is-active" : ""}`}
                >
                  <kbd>C</kbd> Clear
                </span>
              )}
              <span
                className={`kbd-pill${pressedKey === "Skip" ? " is-active" : ""}`}
              >
                <kbd>Space</kbd> Skip
              </span>
              {config.mode !== "visual" && (
                <>
                  <span
                    className={`kbd-pill${pressedKey === "Repeat" ? " is-active" : ""}`}
                  >
                    <kbd>R</kbd> Repeat
                  </span>
                  <span
                    className={`kbd-pill${pressedKey === "Peek" ? " is-active" : ""}`}
                  >
                    <kbd>V</kbd> Peek
                  </span>
                </>
              )}
            </div>
          )}

          {showKeypad && !isMcqStage && !isComparisonStage && (
            <div className="keypad-grid" role="group" aria-label="Numeric keypad">
              {["7", "8", "9", "4", "5", "6", "1", "2", "3", "-", "0", "⌫"].map(
                (key) => {
                  const isNegKey = key === "-";
                  const negDisabled = isNegKey && !problemAllowsNegative;
                  return (
                    <button
                      key={key}
                      type="button"
                      className={`keypad-btn${pressedKey === key ? " is-pressed" : ""}`}
                      aria-disabled={negDisabled ? "true" : undefined}
                      onPointerDown={(e) => {
                        flashPressedKey(key);
                        if (showKeypad) {
                          e.preventDefault();
                        }
                      }}
                      onClick={() => {
                        if (key === "⌫") {
                          handleInputChange(inputVal.slice(0, -1), "keypad");
                        } else if (key === "-") {
                          if (!problemAllowsNegative) {
                            triggerReject("Negatives disabled");
                          } else {
                            handleInputChange(
                              inputVal.startsWith("-")
                                ? inputVal.slice(1)
                                : `-${inputVal}`,
                              "keypad",
                            );
                          }
                        } else {
                          handleInputChange(`${inputVal}${key}`, "keypad");
                        }
                        focusIfHardwareKeyboard();
                      }}
                    >
                      {key}
                    </button>
                  );
                },
              )}
              {allowDecimal && (
                <div className="keypad-extra-row">
                  <button
                    type="button"
                    className={`keypad-btn${pressedKey === "." ? " is-pressed" : ""}`}
                    onPointerDown={(e) => {
                      flashPressedKey(".");
                      if (showKeypad) e.preventDefault();
                    }}
                    onClick={() => {
                      handleInputChange(`${inputVal}.`, "keypad");
                      focusIfHardwareKeyboard();
                    }}
                  >
                    .
                  </button>
                  {allowSlash && (
                    <button
                      type="button"
                      className={`keypad-btn${pressedKey === "/" ? " is-pressed" : ""}`}
                      onPointerDown={(e) => {
                        flashPressedKey("/");
                        if (showKeypad) e.preventDefault();
                      }}
                      onClick={() => {
                        handleInputChange(`${inputVal}/`, "keypad");
                        focusIfHardwareKeyboard();
                      }}
                    >
                      /
                    </button>
                  )}
                  {allowPctKey && (
                    <button
                      type="button"
                      className={`keypad-btn${pressedKey === "%" ? " is-pressed" : ""}`}
                      onPointerDown={(e) => {
                        flashPressedKey("%");
                        if (showKeypad) e.preventDefault();
                      }}
                      onClick={() => {
                        handleInputChange(`${inputVal}%`, "keypad");
                        focusIfHardwareKeyboard();
                      }}
                    >
                      %
                    </button>
                  )}
                </div>
              )}
              {(config.submissionMode === "enter" || allowDecimal) && (
                <button
                  type="submit"
                  form="drill-answer-form"
                  className={`btn btn-primary keypad-submit-btn${pressedKey === "Enter" ? " is-pressed" : ""}`}
                  onPointerDown={(e) => {
                    flashPressedKey("Enter");
                    if (showKeypad && isCoarsePointer) {
                      e.preventDefault();
                    }
                  }}
                >
                  Submit
                </button>
              )}
            </div>
          )}

          <div
            className={`feedback-banner ${
              feedback
                ? feedback.kind === "ok"
                  ? "feedback-ok"
                  : feedback.kind === "warn"
                    ? "feedback-warn"
                    : "feedback-err"
                : ""
            }`}
            aria-live="polite"
            style={{ visibility: feedback ? "visible" : "hidden" }}
          >
            {feedback?.kind === "ok" && (
              <CheckCircle2 size={16} aria-hidden="true" />
            )}
            {feedback?.kind === "warn" && <Clock size={16} aria-hidden="true" />}
            {feedback?.kind === "err" && <XCircle size={16} aria-hidden="true" />}
            <span>{feedback?.text ?? ""}</span>
          </div>
        </section>

        {attempts.length > 0 && (
          <details className="drill-tape-details">
            <summary>
              <span>Attempt Tape ({attempts.length})</span>
              <span>Latest {Math.min(attempts.length, 5)} ▾</span>
            </summary>
            <div className="attempt-tape">
              {[...attempts]
                .reverse()
                .slice(0, 5)
                .map((att) => (
                  <div key={att.seq} className="tape-row">
                    <span className="mono">
                      {config.examRule?.strictHideAnswer ? (
                        <>#{att.seq} · {att.promptText}</>
                      ) : (
                        <>
                          #{att.seq} · {att.promptText} ={" "}
                          <strong>{att.expectedDisplay}</strong>
                        </>
                      )}
                    </span>
                    <span className="badge-row">
                      {config.examRule?.strictHideAnswer ? (
                        <span className="status-pill is-neutral">
                          {att.status === "skipped" ? "Skipped" : "Logged"} ·{" "}
                          {(att.reactionMs / 1000).toFixed(2)}s
                        </span>
                      ) : att.status === "correct" ? (
                        <span
                          className={`status-pill ${att.isSlow ? "is-warn" : "is-ok"}`}
                        >
                          {att.isSlow ? "Slow" : "Exact"} ·{" "}
                          {(att.reactionMs / 1000).toFixed(2)}s
                        </span>
                      ) : (
                        <span className="status-pill is-err">
                          {att.status === "wrong"
                            ? `Entered ${att.rawInput || att.userAnswer}`
                            : att.status}{" "}
                          · {(att.reactionMs / 1000).toFixed(2)}s
                        </span>
                      )}
                    </span>
                  </div>
                ))}
            </div>
          </details>
        )}
      </div>
    );
  }

  if (phase === "summary") {
    const total = attempts.length;
    const correct = attempts.filter((a) => a.status === "correct").length;
    const issues = savedAttempts.filter(
      (a) => a.status !== "correct" || a.isSlow,
    );
    const fallbackIssues = attempts.filter(
      (a) => a.status !== "correct" || a.isSlow,
    );
    const accuracy = total > 0 ? ((correct / total) * 100).toFixed(1) : "0.0";
    const latencies = attempts.map((a) => a.reactionMs).sort((x, y) => x - y);
    const meanMs =
      latencies.length > 0
        ? Math.round(latencies.reduce((s, v) => s + v, 0) / latencies.length)
        : 0;
    const p90Ms =
      latencies.length > 0
        ? latencies[
            Math.min(latencies.length - 1, Math.ceil(0.9 * latencies.length) - 1)
          ]
        : 0;
    const keystrokeSamples = attempts.filter(
      (a): a is LocalAttempt & { firstKeystrokeMs: number } =>
        a.firstKeystrokeMs !== null,
    );
    const meanThinkMs =
      keystrokeSamples.length > 0
        ? Math.round(
            keystrokeSamples.reduce((s, a) => s + a.firstKeystrokeMs, 0) /
              keystrokeSamples.length,
          )
        : null;
    const meanTypeMs =
      keystrokeSamples.length > 0
        ? Math.round(
            keystrokeSamples.reduce(
              (s, a) => s + Math.max(0, a.reactionMs - a.firstKeystrokeMs),
              0,
            ) / keystrokeSamples.length,
          )
        : null;
    const ppmNumeric = savedSession
      ? savedSession.ppm
      : Number(((correct / Math.max(1000, elapsedMs)) * 60_000).toFixed(1));
    const computedNetScore =
      savedSession?.netScore !== undefined && savedSession?.netScore !== null
        ? savedSession.netScore
        : config.examRule
          ? Number(
              attempts
                .reduce((sum, a) => {
                  if (a.status === "correct") return sum + config.examRule!.correctPts;
                  if (a.status === "wrong") return sum + config.examRule!.wrongPts;
                  return sum + config.examRule!.skipPts;
                }, 0)
                .toFixed(2),
            )
          : null;
    const minuteSplits =
      savedSession?.minuteSplits && savedSession.minuteSplits.length > 0
        ? savedSession.minuteSplits
        : computeMinuteSplits(attempts, elapsedMs);
    const fatigue = computeFatigueSummary(minuteSplits);
    const benchmark = evaluateIndustryBenchmark({
      preset:
        savedSession?.preset ??
        (config.targetedDrillId ? `targeted_${config.targetedDrillId}` : config.preset),
      correctCount: correct,
      totalAttempts: total,
      netScore: computedNetScore,
      passTarget: savedSession?.passTarget ?? config.examRule?.passTarget ?? null,
      ppm: ppmNumeric,
      elapsedMs,
    });

    return (
      <div className="stack-lg">
        <section className="panel" aria-labelledby="debrief-heading">
          <div className="section-header">
            <div>
              <h2 id="debrief-heading" className="section-title">
                Session Debrief
              </h2>
              <p className="section-sub">
                {isSaving
                  ? "Saving telemetry and computing mistake tricks…"
                  : savingError
                    ? "Not saved"
                    : `Logged to ${settings.storageBackend === "gcp" ? "Firestore" : "store"} · ${config.mode.replace("_", " ")}`}
              </p>
            </div>
            <div className="toolbar">
              <button
                type="button"
                className="btn btn-primary"
                onClick={startSession}
              >
                <RotateCcw size={16} aria-hidden="true" /> Run Again
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  onChangeConfig((prev) => ({
                    ...prev,
                    ...structuredClone(DRILL_PRESETS.weakness_drill.config),
                    mode: prev.mode,
                    blindVoiceMode: prev.blindVoiceMode,
                    speechRate: prev.speechRate,
                    operationWeights: weaknessWeights,
                    targetedDrillId: null,
                    targetedDrillLabel: null,
                    examRule: null,
                  }));
                  setPhase("setup");
                }}
              >
                <Sparkles size={16} aria-hidden="true" /> Configure Weakness Drill
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => onOpenMistakes(savedSession?.id)}
              >
                Review All Mistakes ({issues.length || fallbackIssues.length})
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => setPhase("setup")}
              >
                Back to Setup
              </button>
            </div>
          </div>

          {savingError && (
            <div
              className="feedback-banner feedback-err"
              style={{ marginBlockEnd: "1rem", inlineSize: "100%", flexWrap: "wrap" }}
              role="alert"
            >
              <XCircle size={16} aria-hidden="true" />
              <span style={{ flex: "1 1 14rem", overflowWrap: "anywhere" }}>
                This drill is not saved ({savingError}). Leaving this screen or
                starting another drill loses it.
              </span>
              <button
                type="button"
                className="btn btn-sm"
                aria-disabled={isSaving ? "true" : undefined}
                onClick={() => {
                  const payload = sessionPayloadRef.current;
                  if (payload && !isSaving) void saveFinishedDrill(payload);
                }}
              >
                <RotateCcw size={14} aria-hidden="true" />{" "}
                {isSaving ? "Saving…" : "Retry save"}
              </button>
            </div>
          )}

          <div className="kpi-strip">
            {computedNetScore !== null && (
              <div className="kpi-cell">
                <span className="kpi-label">Net Score</span>
                <span className="kpi-value">
                  {computedNetScore > 0 ? `+${computedNetScore}` : computedNetScore}
                  {benchmark.passed !== undefined && (
                    <span
                      className={`status-pill ${benchmark.passed ? "is-ok" : "is-err"}`}
                      style={{ marginInlineStart: "0.4rem", verticalAlign: "middle" }}
                    >
                      {benchmark.passed ? "PASS" : "BELOW CUTOFF"}
                    </span>
                  )}
                </span>
              </div>
            )}
            <div className="kpi-cell">
              <span className="kpi-label">Score</span>
              <span className="kpi-value">
                {correct} / {total}
              </span>
            </div>
            <div className="kpi-cell">
              <span className="kpi-label">Throughput</span>
              <span className="kpi-value">{ppmNumeric} Q/min</span>
            </div>
            <div className="kpi-cell">
              <span className="kpi-label">Accuracy</span>
              <span className="kpi-value">{accuracy}%</span>
            </div>
            <div className="kpi-cell">
              <span className="kpi-label">Mean / P90 Latency</span>
              <span className="kpi-value">
                {(meanMs / 1000).toFixed(2)}s / {(p90Ms / 1000).toFixed(2)}s
              </span>
            </div>
            {meanThinkMs !== null && meanTypeMs !== null && (
              <div className="kpi-cell">
                <span className="kpi-label">Think / Type Split</span>
                <span className="kpi-value">
                  {(meanThinkMs / 1000).toFixed(2)}s / {(meanTypeMs / 1000).toFixed(2)}s
                </span>
              </div>
            )}
          </div>

          <div className="divider-top" style={{ marginBlockStart: "1rem", display: "grid", gap: "0.55rem" }}>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: "0.65rem",
                flexWrap: "wrap",
              }}
            >
              <div>
                <strong style={{ fontSize: "0.9375rem" }}>
                  {benchmark.benchmarkName}
                </strong>
                <p className="hint">{benchmark.note}</p>
              </div>
              <div className="badge-row">
                <span
                  className={`status-pill ${
                    benchmark.passed === false ? "is-warn" : "is-ok"
                  }`}
                >
                  {benchmark.tier}
                </span>
                <span className="status-pill is-neutral">
                  {benchmark.percentileLabel}
                </span>
              </div>
            </div>
            <progress
              className="benchmark-progress"
              value={benchmark.meterValue}
              max={benchmark.meterMax}
              aria-label={`${benchmark.benchmarkName} score meter`}
            />
          </div>

          {fatigue && (
            <figure className="divider-top" style={{ margin: "1rem 0 0" }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: "0.5rem",
                  flexWrap: "wrap",
                  marginBlockEnd: "0.65rem",
                }}
              >
                <strong style={{ fontSize: "0.9rem" }}>
                  Minute-by-Minute Endurance &amp; Fatigue
                </strong>
                <span
                  className={`status-pill ${
                    fatigue.decayPct > 12 ? "is-warn" : "is-ok"
                  }`}
                >
                  {fatigue.label}
                </span>
              </div>
              <div className="fatigue-bars">
                {minuteSplits.map((split) => (
                  <div key={split.minute} className="fatigue-col">
                    <span className="hint mono">
                      {(split.meanMs / 1000).toFixed(2)}s
                    </span>
                    <span className="mono" style={{ fontSize: "0.8125rem", fontWeight: 600 }}>
                      {split.accuracyPct}%
                    </span>
                    <span className="status-pill is-neutral mono">
                      Min {split.minute} ({split.attempted}Q)
                    </span>
                  </div>
                ))}
              </div>
              <figcaption className="hint" style={{ marginBlockStart: "0.45rem" }}>
                Compares mean response speed and accuracy per minute across the session.
              </figcaption>
            </figure>
          )}
        </section>

        <section className="panel" aria-labelledby="debrief-issues-heading">
          <div className="section-header">
            <div>
              <h3 id="debrief-issues-heading" className="section-title">
                Mistakes &amp; Slow Solves (
                {savedAttempts.length ? issues.length : fallbackIssues.length})
              </h3>
              <p className="section-sub">
                Every wrong, skipped, timed-out, or over-pace problem includes a mental shortcut.
              </p>
            </div>
          </div>

          {(savedAttempts.length ? issues : fallbackIssues).length === 0 ? (
            <div className="feedback-banner feedback-ok">
              <CheckCircle2 size={18} aria-hidden="true" />
              <span>
                Clean sprint — 100% accurate and every solve inside your{" "}
                {(config.targetMs / 1000).toFixed(1)}s pace target.
              </span>
            </div>
          ) : (
            <div className="flat-list">
              {(savedAttempts.length > 0 ? issues : fallbackIssues).map(
                (item, idx) => {
                  const isPersisted = "id" in item;
                  const fallbackMatch = !isPersisted
                    ? item
                    : attempts.find((a) => a.seq === item.seq);
                  const trick =
                    (!isPersisted ? item.trickOverride : fallbackMatch?.trickOverride) ??
                    analyzeProblemTrick(
                      item.op,
                      item.a,
                      item.b,
                      item.correctAnswer,
                    );
                  const errCat = isPersisted
                    ? item.errorCategory
                    : classifyAttemptError({
                        status: item.status,
                        correctAnswer: item.correctAnswer,
                        userAnswer: item.userAnswer,
                        reactionMs: item.reactionMs,
                        targetMs: config.targetMs,
                      });
                  const displayPrompt =
                    item.promptText ?? formatProblemDisplay(item.op, item.a, item.b);
                  const displayExpectedRaw =
                    item.expectedDisplay ?? String(item.correctAnswer);
                  const displayExpected =
                    item.answerKind === "probability" && displayExpectedRaw.includes("/")
                      ? `${displayExpectedRaw} (${(item.correctAnswer * 100).toFixed(1).replace(/\.0$/, "")}%)`
                      : displayExpectedRaw;
                  const displayYours = item.rawInput || (item.userAnswer !== null ? String(item.userAnswer) : "—");
                  return (
                    <div
                      key={isPersisted ? item.id : idx}
                      className="flat-row"
                    >
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          gap: "0.75rem",
                          flexWrap: "wrap",
                        }}
                      >
                        <span
                          className="mono"
                          style={{ fontSize: "1rem", fontWeight: 600 }}
                        >
                          {displayPrompt} → {displayExpected}
                        </span>
                        <div className="badge-row">
                          <span
                            className={`status-pill ${
                              item.status === "correct" ? "is-warn" : "is-err"
                            }`}
                          >
                            {ERROR_CATEGORY_LABEL[errCat]} ·{" "}
                            {(item.reactionMs / 1000).toFixed(2)}s
                          </span>
                          {item.status === "wrong" && (
                            <span className="status-pill is-neutral">
                              Yours: {displayYours}
                            </span>
                          )}
                          {isPersisted && (
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => onAskCoachAboutAttempt(item.id)}
                            >
                              Ask Gemini Coach
                            </button>
                          )}
                        </div>
                      </div>
                      <p
                        style={{
                          fontSize: "0.875rem",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {isPersisted && item.promptText ? (
                          <>
                            <strong>Shortcut / Rule:</strong> {item.trickSummary}
                          </>
                        ) : (
                          <>
                            <strong>{trick.strategyName}:</strong>{" "}
                            {trick.steps.join(" ")}
                          </>
                        )}
                      </p>
                    </div>
                  );
                },
              )}
            </div>
          )}
        </section>
      </div>
    );
  }

  const activeTargetedMeta = getTargetedDrillMeta(
    config.targetedDrillId as ClassicTargetedDrillId | null | undefined,
  );
  const activeOtMeta = getOtExamMeta(config.targetedDrillId);
  const activeTrackMeta = getQuantTrackMeta(config.targetedDrillId);
  const activeProbMeta = getProbDrillMeta(config.targetedDrillId);
  const srSummary = summarizeSpacedDeck(spacedCards);
  // spacedCards holds only the most urgent part of a large deck; the overview counts all of it.
  const srDueCount = overview?.dueReviewCount ?? srSummary.dueCount;
  const unreviewedCount = overview?.unreviewedIssuesCount ?? 0;
  const weakPatterns = overview?.weakPatterns ?? [];

  const activeFormatSummary =
    config.format === "timed"
      ? `${config.durationSec}s Timed`
      : config.format === "fixed"
        ? `${config.questionCount} Questions`
        : "Endless Flow";
  const activeModeLabel =
    config.mode === "visual"
      ? "Visual"
      : config.mode === "voice_keys"
        ? "Audio + Keys"
        : "Hands-Free";
  const activePresetLabel = config.targetedDrillLabel
    ? config.targetedDrillLabel
    : config.preset !== "custom" && config.preset !== "targeted"
      ? DRILL_PRESETS[config.preset].name
      : "Custom Mix";
  const customizeSummary = [
    config.operations.map((o) => OP_SYMBOL[o]).join(" "),
    config.submissionMode === "enter"
      ? "Enter Key"
      : config.submissionMode === "length_auto"
        ? "Auto Length"
        : "Exact Auto",
    (config.responseFormat ?? "numeric") === "mcq" ? "MCQ" : "Type Number",
    config.ranges.sub.allowNegative ? "Negatives On" : null,
    perQuestionTimeoutSec > 0 ? `${perQuestionTimeoutSec}s cutoff` : null,
    settings.showTimingBar ? "Timing Bar On" : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const otOptionsSummary = `${otResponseFormat === "mcq" ? "4-Choice MCQ" : "Numeric"} · ${otStrictMode ? "Strict Mode" : "Live Feedback"}`;
  const probOptionsSummary = `${probDifficulty === "core" ? "Core" : probDifficulty === "desk" ? "Desk" : "Interview"} · ${probResponseFormat === "mcq" ? "4-Choice MCQ" : "Type Fraction"} · ${probTimedSprint ? "2m Timed" : "Untimed"}${probStrictMode ? " · Strict" : ""}`;
  const isClassicTargetedActive = Boolean(
    config.targetedDrillId &&
      !activeOtMeta &&
      !activeTrackMeta &&
      !activeProbMeta &&
      config.targetedDrillId !== "spaced_review",
  );

  return (
    <div className="stack-md">
      <div className="view-header">
        <div>
          <h2 id="setup-heading" className="view-title">
            Mental Math
          </h2>
          <p className="view-sub">
            {activePresetLabel} · <strong>{activeFormatSummary}</strong> ·{" "}
            {activeModeLabel} ·{" "}
            <span className="mono">{(config.targetMs / 1000).toFixed(1)}s</span>{" "}
            pace
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          disabled={config.operations.length === 0}
          onClick={startSession}
        >
          <Play size={16} aria-hidden="true" /> Start Drill
        </button>
      </div>

      {config.targetedDrillLabel && (
        <div className="target-banner" role="status" style={{ marginBlockEnd: 0 }}>
          <div style={{ display: "grid", gap: "0.18rem" }}>
            <strong style={{ fontSize: "0.9rem" }}>
              Active Target: {config.targetedDrillLabel}
            </strong>
            <span className="hint" style={{ color: "var(--text-secondary)" }}>
              {activeTargetedMeta?.focusCue ??
                activeOtMeta?.subtitle ??
                activeTrackMeta?.focusCue ??
                activeProbMeta?.focusCue ??
                (config.targetedDrillId === "spaced_review"
                  ? "SM-2 Leitner spaced review of your due weak facts and patterns."
                  : config.targetedDrillId === "mistake_replay"
                    ? "Replays your recent missed/slow problems interleaved with fresh sibling variations."
                    : "Focused repetition on your weak arithmetic pattern.")}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={clearTargetedDrill}
          >
            Clear Target
          </button>
        </div>
      )}

      <div
        ref={setupTablistRef}
        role="tablist"
        aria-label="Training tracks"
        className="games-tablist"
        onKeyDown={handleSetupTabKeyDown}
        {...({ focusgroup: "tablist nomemory" } as Record<string, string>)}
      >
        {SETUP_TABS.map((tab) => {
          const isSelected = setupTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                setupTabRefs.current[tab.id] = el;
              }}
              type="button"
              role="tab"
              id={`${setupUid}-tab-${tab.id}`}
              className="games-tab"
              aria-selected={isSelected}
              tabIndex={isSelected ? 0 : -1}
              onClick={() => setSetupTab(tab.id)}
              {...(isSelected ? { focusgroupstart: "" } : {})}
            >
              {tab.label}
              {tab.id === "spaced" && srDueCount > 0 && (
                <span
                  className="nav-badge"
                  style={{ marginInlineStart: "0.4rem" }}
                >
                  {srDueCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Arithmetic (Presets first, progressive disclosure for power options) */}
      <div
        role="tabpanel"
        aria-labelledby={`${setupUid}-tab-classic`}
        hidden={setupTab !== "classic"}
        className="stack-md"
      >
        <div>
          <h3 className="group-heading" style={{ marginBlockStart: 0 }}>
            Presets
          </h3>
          <div className="preset-grid-cards">
            {(
              Object.keys(DRILL_PRESETS) as Array<
                Exclude<PresetId, "custom" | "targeted">
              >
            ).map((id) => {
              const preset = DRILL_PRESETS[id];
              const isPressed =
                config.preset === id && !config.targetedDrillId;
              return (
                <button
                  key={id}
                  type="button"
                  className="subgrid-card"
                  aria-pressed={isPressed}
                  onClick={() => applyPreset(id)}
                >
                  <span className="preset-name">{preset.name}</span>
                  <span className="preset-desc">{preset.subtitle}</span>
                  <span className="status-pill is-neutral">{preset.badge}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="quick-tune-bar">
          <fieldset className="control-group" style={{ display: "flex", alignItems: "center", gap: "0.65rem", flexWrap: "wrap" }}>
            <legend className="visually-hidden">Training Mode</legend>
            <div className="segmented-control">
              <div className="choice-chip">
                <input
                  type="radio"
                  id="mode-visual"
                  name="train-mode"
                  checked={config.mode === "visual"}
                  onChange={() =>
                    onChangeConfig((c) => ({ ...c, mode: "visual" }))
                  }
                />
                <label htmlFor="mode-visual">
                  <Eye size={14} aria-hidden="true" /> Visual
                </label>
              </div>
              <div className="choice-chip">
                <input
                  type="radio"
                  id="mode-voice-keys"
                  name="train-mode"
                  checked={config.mode === "voice_keys"}
                  onChange={() =>
                    onChangeConfig((c) => ({ ...c, mode: "voice_keys" }))
                  }
                />
                <label htmlFor="mode-voice-keys">
                  <Headphones size={14} aria-hidden="true" /> Voice: Audio + Keys
                </label>
              </div>
              <div className="choice-chip">
                <input
                  type="radio"
                  id="mode-voice-hf"
                  name="train-mode"
                  checked={config.mode === "voice_handsfree"}
                  onChange={() =>
                    onChangeConfig((c) => ({ ...c, mode: "voice_handsfree" }))
                  }
                />
                <label htmlFor="mode-voice-hf">
                  <Mic size={14} aria-hidden="true" /> Voice: Hands-Free
                </label>
              </div>
            </div>
          </fieldset>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setRangeModalOpen(true)}
          >
            <Sliders size={14} aria-hidden="true" /> Customize Operand Ranges &amp; Timer
          </button>
        </div>

        {config.mode !== "visual" && (
          <div className="panel-subtle" style={{ display: "grid", gap: "0.55rem" }}>
            <label
              htmlFor="voice-blind-mode"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.5rem",
                fontSize: "0.875rem",
                cursor: "pointer",
              }}
            >
              <input
                id="voice-blind-mode"
                type="checkbox"
                checked={config.blindVoiceMode}
                onChange={(e) =>
                  onChangeConfig((c) => ({
                    ...c,
                    blindVoiceMode: e.target.checked,
                  }))
                }
              />
              Blind Audio Mode (hide visual equation until Peek)
            </label>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.6rem",
                flexWrap: "wrap",
              }}
            >
              <button
                type="button"
                className="btn btn-sm"
                onClick={handleTestVoice}
              >
                <Volume2 size={14} aria-hidden="true" />{" "}
                {testingVoice ? "Playing sample…" : "Test Voice"}
              </button>
              <span className="hint">
                {settings.cloudTtsEnabled
                  ? "Uses Google Cloud Neural voice."
                  : "Tap Test Voice to unlock iPhone audio before starting."}
              </span>
            </div>
            {audioError && <p className="hint">{audioError}</p>}
            {config.mode === "voice_handsfree" && !speechRecSupported && (
              <p className="hint">
                SpeechRecognition is unavailable on this browser; Audio + Keypad stays active automatically.
              </p>
            )}
          </div>
        )}

        <details className="disclosure-panel">
          <summary>
            <span>Customize Drill</span>
            <span className="disclosure-meta">
              <span>{customizeSummary}</span>
              <span className="disclosure-chevron" aria-hidden="true">
                <ChevronDown size={16} />
              </span>
            </span>
          </summary>
          <div className="disclosure-body">
            <fieldset className="control-group">
              <legend>Operations &amp; Sign Rules</legend>
              <div className="badge-row">
                {(["add", "sub", "mul", "div"] as Operation[]).map((op) => (
                  <div key={op} className="choice-chip">
                    <input
                      type="checkbox"
                      id={`op-${op}`}
                      checked={config.operations.includes(op)}
                      onChange={() => toggleOp(op)}
                    />
                    <label htmlFor={`op-${op}`}>
                      <span className="mono">{OP_SYMBOL[op]}</span> {OP_LABEL[op]}
                    </label>
                  </div>
                ))}
              </div>
              <div style={{ marginBlockStart: "0.65rem" }}>
                <label
                  htmlFor="sub-allow-negative"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.5rem",
                    fontSize: "0.875rem",
                    cursor: "pointer",
                  }}
                >
                  <input
                    id="sub-allow-negative"
                    type="checkbox"
                    checked={config.ranges.sub.allowNegative}
                    onChange={(e) =>
                      onChangeConfig((c) => ({
                        ...c,
                        preset: "custom",
                        ranges: {
                          ...c.ranges,
                          sub: {
                            ...c.ranges.sub,
                            allowNegative: e.target.checked,
                          },
                        },
                      }))
                    }
                  />
                  Allow negative subtraction results (e.g. 154 − 353 = −199)
                </label>
              </div>
            </fieldset>

            <fieldset className="control-group divider-top">
              <legend>Answer Submission</legend>
              <div className="badge-row">
                {(
                  [
                    { id: "enter", label: "Enter Key (Log Wrong Answers)" },
                    { id: "length_auto", label: "Auto at Digit Length" },
                    { id: "exact_auto", label: "Exact Match Auto (Zetamac)" },
                  ] as Array<{ id: SubmissionMode; label: string }>
                ).map((item) => (
                  <div key={item.id} className="choice-chip">
                    <input
                      type="radio"
                      id={`sub-${item.id}`}
                      name="submission-mode"
                      checked={config.submissionMode === item.id}
                      onChange={() =>
                        onChangeConfig((c) => ({ ...c, submissionMode: item.id }))
                      }
                    />
                    <label htmlFor={`sub-${item.id}`}>{item.label}</label>
                  </div>
                ))}
              </div>
            </fieldset>

            <div className="divider-top" style={{ display: "flex", flexWrap: "wrap", gap: "1rem 1.5rem", alignItems: "end" }}>
              <div className="field" style={{ flex: "1 1 210px", maxInlineSize: "280px" }}>
                <label htmlFor="q-timeout-select">Per-question cutoff</label>
                <select
                  id="q-timeout-select"
                  className="select"
                  value={perQuestionTimeoutSec}
                  onChange={(e) => setPerQuestionTimeoutSec(Number(e.target.value))}
                >
                  <option value={0}>No cutoff (track slow solves)</option>
                  <option value={4}>4s strict cutoff</option>
                  <option value={6}>6s cutoff</option>
                  <option value={10}>10s cutoff</option>
                </select>
              </div>

              <fieldset className="control-group">
                <legend>Answer Format</legend>
                <div className="segmented-control">
                  {(
                    [
                      { id: "numeric", label: "Type Number" },
                      { id: "mcq", label: "4-Choice Trap MCQ" },
                    ] as Array<{ id: ResponseFormat; label: string }>
                  ).map((fmt) => (
                    <div key={fmt.id} className="choice-chip">
                      <input
                        type="radio"
                        id={`resp-fmt-${fmt.id}`}
                        name="resp-format"
                        checked={(config.responseFormat ?? "numeric") === fmt.id}
                        onChange={() =>
                          onChangeConfig((c) => ({ ...c, responseFormat: fmt.id }))
                        }
                      />
                      <label htmlFor={`resp-fmt-${fmt.id}`}>{fmt.label}</label>
                    </div>
                  ))}
                </div>
              </fieldset>
            </div>

            {onToggleTimingBar && (
              <div className="divider-top">
                <label
                  htmlFor="drill-show-timing-bar"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.5rem",
                    fontSize: "0.875rem",
                    cursor: "pointer",
                  }}
                >
                  <input
                    id="drill-show-timing-bar"
                    type="checkbox"
                    checked={settings.showTimingBar}
                    onChange={(e) => onToggleTimingBar(e.target.checked)}
                  />
                  Show live timing bar during drills and games
                </label>
              </div>
            )}
          </div>
        </details>

        <details
          className="disclosure-panel"
          open={isClassicTargetedActive || undefined}
        >
          <summary>
            <span>Targeted Skill Drills</span>
            <span className="disclosure-meta">
              <span>
                {TARGETED_DRILLS.length} drills
                {unreviewedCount > 0 ? ` · ${unreviewedCount} unreviewed` : ""}
              </span>
              <span className="disclosure-chevron" aria-hidden="true">
                <ChevronDown size={16} />
              </span>
            </span>
          </summary>
          <div className="disclosure-body">
            {(onStartMistakeReplay || weakPatterns.length > 0) && (
              <div className="smart-strip">
                {onStartMistakeReplay && (
                  <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={loadingReplay}
                      aria-pressed={config.targetedDrillId === "mistake_replay"}
                      onClick={async () => {
                        setLoadingReplay(true);
                        try {
                          await onStartMistakeReplay();
                        } finally {
                          setLoadingReplay(false);
                        }
                      }}
                    >
                      <Play size={13} aria-hidden="true" />{" "}
                      {loadingReplay ? "Building Replay…" : "Load Replay Queue"}
                    </button>
                    <span className="hint mono">{unreviewedCount} unreviewed</span>
                  </div>
                )}

                {onStartPatternFocus && weakPatterns.length > 0 && (
                  <div className="badge-row" role="group" aria-label="Weak pattern focus">
                    {weakPatterns.slice(0, 3).map((pat) => {
                      const isActivePattern =
                        config.targetedDrillId === "pattern_focus" &&
                        config.targetPatternTag === pat.patternTag;
                      const issuePct = Math.round((pat.issueCount / Math.max(1, pat.total)) * 100);
                      return (
                        <button
                          key={`${pat.op}-${pat.patternTag}`}
                          type="button"
                          className={`btn btn-sm${isActivePattern ? " btn-primary" : ""}`}
                          aria-pressed={isActivePattern}
                          onClick={() => onStartPatternFocus(pat.patternTag, pat.op)}
                        >
                          {formatPatternLabel(pat.patternTag)} · {issuePct}%
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="badge-row" role="group" aria-label="Targeted drill categories">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "speed", label: "Speed & Shortcuts" },
                  { id: "accuracy", label: "Accuracy & Load" },
                  { id: "voice", label: "Voice" },
                ] as Array<{ id: TargetFilter; label: string }>
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`btn btn-sm${targetFilter === cat.id ? " btn-primary" : ""}`}
                  aria-pressed={targetFilter === cat.id}
                  onClick={() => setTargetFilter(cat.id)}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="preset-grid-cards">
              {filteredTargetedDrills.map((drill) => {
                const isPressed = config.targetedDrillId === drill.id;
                return (
                  <button
                    key={drill.id}
                    type="button"
                    className="subgrid-card"
                    aria-pressed={isPressed}
                    onClick={() => applyTargetedDrill(drill.id)}
                  >
                    <span className="preset-name">{drill.name}</span>
                    <span className="preset-desc">
                      {drill.subtitle}
                      <span className="target-example-chip mono">{drill.example}</span>
                    </span>
                    <span className="status-pill is-neutral">{drill.badge}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </details>
      </div>

      {/* Tab 2: OT Exams */}
      <div
        role="tabpanel"
        aria-labelledby={`${setupUid}-tab-ot_exams`}
        hidden={setupTab !== "ot_exams"}
        className="stack-md"
      >
        <div className="preset-grid-cards">
          {OT_EXAM_PRESETS.map((exam) => {
            const isPressed = config.targetedDrillId === exam.id;
            return (
              <button
                key={exam.id}
                type="button"
                className="subgrid-card"
                aria-pressed={isPressed}
                onClick={() => applyOtExam(exam.id)}
              >
                <span className="preset-name">{exam.name}</span>
                <span className="preset-desc">{exam.subtitle}</span>
                <span className="status-pill is-neutral">{exam.badge}</span>
              </button>
            );
          })}
        </div>

        <details className="disclosure-panel">
          <summary>
            <span>Exam Options</span>
            <span className="disclosure-meta">
              <span>{otOptionsSummary}</span>
              <span className="disclosure-chevron" aria-hidden="true">
                <ChevronDown size={16} />
              </span>
            </span>
          </summary>
          <div className="disclosure-body">
            <fieldset className="control-group">
              <legend>Exam Format</legend>
              <div className="segmented-control">
                {(
                  [
                    { id: "mcq", label: "Multiple Choice (4 Adversarial Traps)" },
                    { id: "numeric", label: "Numeric Entry" },
                  ] as Array<{ id: ResponseFormat; label: string }>
                ).map((fmt) => (
                  <div key={fmt.id} className="choice-chip">
                    <input
                      type="radio"
                      id={`ot-fmt-${fmt.id}`}
                      name="ot-response-format"
                      checked={otResponseFormat === fmt.id}
                      onChange={() => {
                        setOtResponseFormat(fmt.id);
                        if (config.examRule) {
                          onChangeConfig((c) => ({ ...c, responseFormat: fmt.id }));
                        }
                      }}
                    />
                    <label htmlFor={`ot-fmt-${fmt.id}`}>{fmt.label}</label>
                  </div>
                ))}
              </div>
            </fieldset>

            <label
              htmlFor="ot-strict-mode"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.5rem",
                fontSize: "0.875rem",
                cursor: "pointer",
              }}
            >
              <input
                id="ot-strict-mode"
                type="checkbox"
                checked={otStrictMode}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setOtStrictMode(checked);
                  if (config.examRule) {
                    onChangeConfig((c) => ({
                      ...c,
                      examRule: c.examRule
                        ? { ...c.examRule, strictHideAnswer: checked }
                        : null,
                    }));
                  }
                }}
              />
              Strict OT Mode (hide right/wrong feedback &amp; answers until Session Debrief)
            </label>
          </div>
        </details>
      </div>

      {/* Tab 3: Quant Tracks */}
      <div
        role="tabpanel"
        aria-labelledby={`${setupUid}-tab-quant_tracks`}
        hidden={setupTab !== "quant_tracks"}
      >
        <div className="preset-grid-cards">
          {QUANT_TRACKS.map((track) => {
            const isPressed = config.targetedDrillId === track.id;
            return (
              <button
                key={track.id}
                type="button"
                className="subgrid-card"
                aria-pressed={isPressed}
                onClick={() => applyQuantTrack(track.id)}
              >
                <span className="preset-name">{track.name}</span>
                <span className="preset-desc">
                  {track.subtitle}
                  <span className="target-example-chip mono">{track.example}</span>
                </span>
                <span className="status-pill is-neutral">{track.badge}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab 4: Probability & EV */}
      <div
        role="tabpanel"
        aria-labelledby={`${setupUid}-tab-prob_ev`}
        hidden={setupTab !== "prob_ev"}
        className="stack-md"
      >
        <div className="badge-row" role="group" aria-label="Probability and EV categories">
          {(
            [
              { id: "all", label: "All Topics" },
              { id: "probability", label: "Probability" },
              { id: "ev", label: "EV & Edge" },
            ] as Array<{ id: ProbCategory; label: string }>
          ).map((cat) => (
            <button
              key={cat.id}
              type="button"
              className={`btn btn-sm${probCategoryFilter === cat.id ? " btn-primary" : ""}`}
              aria-pressed={probCategoryFilter === cat.id}
              onClick={() => setProbCategoryFilter(cat.id)}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <details className="disclosure-panel">
          <summary>
            <span>Drill Options</span>
            <span className="disclosure-meta">
              <span>{probOptionsSummary}</span>
              <span className="disclosure-chevron" aria-hidden="true">
                <ChevronDown size={16} />
              </span>
            </span>
          </summary>
          <div className="disclosure-body">
            <fieldset className="control-group">
              <legend>Difficulty</legend>
              <div className="segmented-control">
                {(
                  [
                    { id: "core", label: "Core" },
                    { id: "desk", label: "Desk" },
                    { id: "interview", label: "Interview" },
                  ] as Array<{ id: ProbDifficulty; label: string }>
                ).map((diff) => (
                  <div key={diff.id} className="choice-chip">
                    <input
                      type="radio"
                      id={`prob-diff-${diff.id}`}
                      name="prob-difficulty"
                      checked={probDifficulty === diff.id}
                      onChange={() => {
                        setProbDifficulty(diff.id);
                        if (isProbDrillId(config.targetedDrillId)) {
                          const activeId = config.targetedDrillId;
                          onChangeConfig((prev) =>
                            buildProbDrillConfig(activeId, prev, {
                              difficulty: diff.id,
                              responseFormat: probResponseFormat,
                              timedSprint: probTimedSprint,
                              strictHideAnswer: probStrictMode,
                            }),
                          );
                        }
                      }}
                    />
                    <label htmlFor={`prob-diff-${diff.id}`}>{diff.label}</label>
                  </div>
                ))}
              </div>
            </fieldset>

            <fieldset className="control-group divider-top">
              <legend>Answer Format</legend>
              <div className="segmented-control">
                {(
                  [
                    { id: "numeric", label: "Type Fraction / Decimal" },
                    { id: "mcq", label: "4-Choice Trap MCQ" },
                  ] as Array<{ id: ResponseFormat; label: string }>
                ).map((fmt) => (
                  <div key={fmt.id} className="choice-chip">
                    <input
                      type="radio"
                      id={`prob-fmt-${fmt.id}`}
                      name="prob-response-format"
                      checked={probResponseFormat === fmt.id}
                      onChange={() => {
                        setProbResponseFormat(fmt.id);
                        if (isProbDrillId(config.targetedDrillId)) {
                          const activeId = config.targetedDrillId;
                          onChangeConfig((prev) =>
                            buildProbDrillConfig(activeId, prev, {
                              difficulty: probDifficulty,
                              responseFormat: fmt.id,
                              timedSprint: probTimedSprint,
                              strictHideAnswer: probStrictMode,
                            }),
                          );
                        }
                      }}
                    />
                    <label htmlFor={`prob-fmt-${fmt.id}`}>{fmt.label}</label>
                  </div>
                ))}
              </div>
            </fieldset>

            <div className="badge-row divider-top">
              <label
                htmlFor="prob-timed-sprint"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.45rem",
                  fontSize: "0.875rem",
                  cursor: "pointer",
                }}
              >
                <input
                  id="prob-timed-sprint"
                  type="checkbox"
                  checked={probTimedSprint}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setProbTimedSprint(checked);
                    if (isProbDrillId(config.targetedDrillId)) {
                      const activeId = config.targetedDrillId;
                      onChangeConfig((prev) =>
                        buildProbDrillConfig(activeId, prev, {
                          difficulty: probDifficulty,
                          responseFormat: probResponseFormat,
                          timedSprint: checked,
                          strictHideAnswer: probStrictMode,
                        }),
                      );
                    }
                  }}
                />
                Timed Sprint (2m)
              </label>

              <label
                htmlFor="prob-strict-mode"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.45rem",
                  fontSize: "0.875rem",
                  cursor: "pointer",
                }}
              >
                <input
                  id="prob-strict-mode"
                  type="checkbox"
                  checked={probStrictMode}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setProbStrictMode(checked);
                    if (config.targetedDrillId === "prob_interview_gauntlet") {
                      onChangeConfig((prev) =>
                        buildProbDrillConfig("prob_interview_gauntlet", prev, {
                          difficulty: probDifficulty,
                          responseFormat: probResponseFormat,
                          timedSprint: probTimedSprint,
                          strictHideAnswer: checked,
                        }),
                      );
                    }
                  }}
                />
                Strict Gauntlet Mode
              </label>
            </div>
          </div>
        </details>

        <div className="preset-grid-cards">
          {filteredProbDrills.map((drill) => {
            const isPressed = config.targetedDrillId === drill.id;
            return (
              <button
                key={drill.id}
                type="button"
                className="subgrid-card"
                aria-pressed={isPressed}
                onClick={() => applyProbDrill(drill.id)}
              >
                <span className="preset-name">{drill.name}</span>
                <span className="preset-desc">
                  {drill.subtitle}
                  <span className="target-example-chip mono">{drill.example}</span>
                </span>
                <span className="status-pill is-neutral">{drill.badge}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Tab 5: Spaced Review */}
      <div
        role="tabpanel"
        aria-labelledby={`${setupUid}-tab-spaced`}
        hidden={setupTab !== "spaced"}
        className="stack-md"
      >
        <div className="kpi-strip">
          <div className="kpi-cell">
            <span className="kpi-label">Due Now</span>
            <span className="kpi-value">{srDueCount}</span>
          </div>
          <div className="kpi-cell">
            <span className="kpi-label">Learning (Box 1–2)</span>
            <span className="kpi-value">
              {overview?.spacedLearningCount ?? srSummary.learningCount}
            </span>
          </div>
          <div className="kpi-cell">
            <span className="kpi-label">Mastered (Box 4–5)</span>
            <span className="kpi-value">
              {overview?.spacedMasteredCount ?? srSummary.masteredCount}
            </span>
          </div>
        </div>

        {spacedCards.length === 0 ? (
          <div className="panel">
            <p className="hint">
              Your SM-2 Spaced Repetition deck populates automatically whenever you miss or slow-solve a problem. Complete a drill or OT exam first to queue weak cards here.
            </p>
          </div>
        ) : (
          <section className="panel stack-md">
            <div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const srCfg = buildSpacedReviewConfig(spacedCards, config);
                  onChangeConfig(srCfg);
                  startSessionWithConfig(srCfg);
                }}
              >
                <Play size={15} aria-hidden="true" /> Start Spaced Review Drill (
                {Math.min(20, Math.max(1, srSummary.dueCount || spacedCards.length))} Q)
              </button>
            </div>

            <div className="flat-list">
              {(srSummary.dueCards.length > 0 ? srSummary.dueCards : spacedCards)
                .slice(0, 6)
                .map((card) => (
                  <div key={card.key} className="flat-row flat-row-inline">
                    <span className="mono">
                      {card.promptText} = <strong>{card.expectedDisplay}</strong>
                    </span>
                    <span className="badge-row">
                      <span className="status-pill is-neutral">
                        {formatPatternLabel(card.patternTag)}
                      </span>
                      <span
                        className={`status-pill ${
                          card.box <= 2 ? "is-warn" : "is-ok"
                        }`}
                      >
                        Box {card.box} · {card.lapses} lapses
                      </span>
                    </span>
                  </div>
                ))}
            </div>
          </section>
        )}
      </div>

      <CustomRangeModal
        open={rangeModalOpen}
        onClose={() => setRangeModalOpen(false)}
        config={config}
        onApply={(next) =>
          onChangeConfig({
            ...next,
            targetedDrillId: null,
            targetedDrillLabel: null,
            targetPatternTag: null,
            seededProblems: undefined,
          })
        }
      />
    </div>
  );
}
