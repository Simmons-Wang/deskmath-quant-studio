import { api, getAuthHeaders } from "./api";

export interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

export interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

export interface SpeechRecognitionEventLike extends Event {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

export interface SpeechRecognitionErrorEventLike extends Event {
  error: string;
  message?: string;
}

export interface SpeechRecognitionLike extends EventTarget {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

export function hasSpeechSynthesis(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function listEnglishVoices(): SpeechSynthesisVoice[] {
  if (!hasSpeechSynthesis()) return [];
  const voices = window.speechSynthesis.getVoices();
  const english = voices.filter((v) => v.lang.toLowerCase().startsWith("en"));
  return english.length > 0 ? english : voices;
}

export function isIosDevice(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
}

export function setAudioSessionType(type: "playback" | "play-and-record"): void {
  if (typeof navigator === "undefined") return;
  try {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession && nav.audioSession.type !== type) {
      nav.audioSession.type = type;
    }
  } catch {
    // ignore unsupported or restricted audioSession
  }
}

let speakSeq = 0;
let sharedAudioEl: HTMLAudioElement | null = null;
let sharedAudioUnlocked = false;
let audioCtxPrimed = false;
let speechPrimed = false;
let activeObjectUrl: string | null = null;
let activeBufferSource: AudioBufferSourceNode | null = null;
let activeUtterance: SpeechSynthesisUtterance | null = null;
let cancelActiveAudioPlayback: (() => void) | null = null;
let cloudTtsUnavailable = false;
let cachedSilentWavDataUri: string | null = null;

interface CachedTtsAudio {
  buffer: ArrayBuffer;
  contentType: string;
}

const MAX_TTS_CACHE_ENTRIES = 24;
const ttsAudioCache = new Map<string, CachedTtsAudio>();

function getCachedTtsAudio(key: string): CachedTtsAudio | undefined {
  return ttsAudioCache.get(key);
}

function setCachedTtsAudio(key: string, entry: CachedTtsAudio): void {
  if (ttsAudioCache.size >= MAX_TTS_CACHE_ENTRIES && !ttsAudioCache.has(key)) {
    const oldestKey = ttsAudioCache.keys().next().value;
    if (oldestKey !== undefined) {
      ttsAudioCache.delete(oldestKey);
    }
  }
  ttsAudioCache.set(key, entry);
}

function getSilentWavDataUri(): string {
  if (cachedSilentWavDataUri) return cachedSilentWavDataUri;

  const sampleRate = 44100;
  const numSamples = 882; // ~20ms silence
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // PCM format
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(36, "data");
  view.setUint32(40, dataBytes, true);

  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  cachedSilentWavDataUri = `data:audio/wav;base64,${window.btoa(binary)}`;
  return cachedSilentWavDataUri;
}

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binary = window.atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const view = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) {
    view[i] = binary.charCodeAt(i);
  }
  return buffer;
}

function getSharedAudioEl(): HTMLAudioElement | null {
  if (typeof window === "undefined" || typeof Audio === "undefined") return null;
  if (!sharedAudioEl) {
    const el = new Audio();
    el.preload = "auto";
    el.setAttribute("playsinline", "");
    (el as HTMLAudioElement & { playsInline?: boolean }).playsInline = true;
    sharedAudioEl = el;
  }
  return sharedAudioEl;
}

function clearSharedAudioHandlers(el: HTMLAudioElement): void {
  el.onplay = null;
  el.onplaying = null;
  el.onended = null;
  el.onerror = null;
}

function revokeActiveObjectUrl(): void {
  if (activeObjectUrl) {
    URL.revokeObjectURL(activeObjectUrl);
    activeObjectUrl = null;
  }
}

function stopActiveBufferSource(): void {
  if (!activeBufferSource) return;
  const src = activeBufferSource;
  activeBufferSource = null;
  src.onended = null;
  try {
    src.stop();
  } catch {
    // ignore already stopped source
  }
  try {
    src.disconnect();
  } catch {
    // ignore disconnect error
  }
}

export function stopSpeaking(): void {
  speakSeq += 1;
  cancelActiveAudioPlayback?.();
  cancelActiveAudioPlayback = null;

  if (sharedAudioEl) {
    clearSharedAudioHandlers(sharedAudioEl);
    try {
      sharedAudioEl.pause();
    } catch {
      // ignore pause error
    }
  }
  revokeActiveObjectUrl();
  stopActiveBufferSource();

  if (hasSpeechSynthesis()) {
    try {
      if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
        window.speechSynthesis.cancel();
      }
    } catch {
      // ignore iOS WebKit cancel quirk
    }
  }
  activeUtterance = null;
}

function speakBrowserSynthesis(params: {
  token: number;
  text: string;
  rate: number;
  voiceName?: string;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
}): () => void {
  if (!hasSpeechSynthesis()) {
    if (params.token === speakSeq) {
      params.onError?.(
        "Voice synthesis is unavailable in this browser; enable Cloud Neural TTS in Settings or tap Peek.",
      );
      params.onStart?.();
    }
    const t = window.setTimeout(() => {
      if (params.token === speakSeq) params.onEnd?.();
    }, 350);
    return () => window.clearTimeout(t);
  }

  let wasBusy = false;
  try {
    wasBusy = window.speechSynthesis.speaking || window.speechSynthesis.pending;
    if (wasBusy) {
      window.speechSynthesis.cancel();
    }
    if (window.speechSynthesis.paused) {
      window.speechSynthesis.resume();
    }
  } catch {
    // ignore iOS WebKit state errors
  }

  const utterance = new SpeechSynthesisUtterance(params.text);
  utterance.lang = "en-US";
  utterance.rate = Math.min(2.0, Math.max(0.7, params.rate));
  utterance.pitch = 1;
  utterance.volume = 1;

  const voices = listEnglishVoices();
  if (params.voiceName) {
    const found = voices.find((v) => v.name === params.voiceName);
    if (found) utterance.voice = found;
  }

  let ended = false;
  let fallbackTimer = 0;
  let speakTimer = 0;

  const finish = () => {
    if (ended) return;
    ended = true;
    window.clearTimeout(fallbackTimer);
    window.clearTimeout(speakTimer);
    if (activeUtterance === utterance) {
      activeUtterance = null;
    }
    if (params.token === speakSeq) {
      params.onEnd?.();
    }
  };

  utterance.onstart = () => {
    if (!ended && params.token === speakSeq) {
      params.onStart?.();
    }
  };
  utterance.onend = finish;
  utterance.onerror = (ev) => {
    const errCode = (ev as SpeechSynthesisErrorEvent).error;
    if (
      !ended &&
      params.token === speakSeq &&
      (errCode === "not-allowed" ||
        errCode === "audio-busy" ||
        errCode === "synthesis-failed" ||
        errCode === "synthesis-unavailable")
    ) {
      params.onError?.(
        "iPhone blocked or muted speech output. Turn off Silent Mode or tap Repeat.",
      );
    }
    finish();
  };

  const estimatedMs = Math.max(
    1800,
    Math.round((params.text.length * 95) / utterance.rate) + 1200,
  );
  fallbackTimer = window.setTimeout(finish, estimatedMs);

  const startSpeak = () => {
    if (ended || params.token !== speakSeq) return;
    activeUtterance = utterance;
    try {
      window.speechSynthesis.speak(utterance);
    } catch {
      params.onError?.(
        "Could not start browser speech synthesis. Tap Repeat or enable Cloud Neural TTS.",
      );
      finish();
    }
  };

  if (wasBusy && isIosDevice()) {
    speakTimer = window.setTimeout(startSpeak, 60);
  } else {
    startSpeak();
  }

  return () => {
    ended = true;
    window.clearTimeout(fallbackTimer);
    window.clearTimeout(speakTimer);
    if (activeUtterance === utterance) {
      activeUtterance = null;
    }
  };
}

let sharedAudioCtx: AudioContext | null = null;

function getAudioCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const Ctx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === "suspended") {
    void sharedAudioCtx.resume();
  }
  return sharedAudioCtx;
}

async function playWithAudioElement(params: {
  token: number;
  buffer: ArrayBuffer;
  contentType: string;
  textLength: number;
  rate: number;
  onStart?: () => void;
  onEnd?: () => void;
}): Promise<boolean> {
  if (params.token !== speakSeq) return true;

  const el = getSharedAudioEl();
  if (!el) return false;

  cancelActiveAudioPlayback?.();
  clearSharedAudioHandlers(el);
  try {
    el.pause();
  } catch {
    // ignore pause error
  }
  revokeActiveObjectUrl();

  const blob = new Blob([params.buffer], {
    type: params.contentType || "audio/mpeg",
  });
  const objectUrl = URL.createObjectURL(blob);
  activeObjectUrl = objectUrl;

  return new Promise<boolean>((resolve) => {
    let started = false;
    let settled = false;
    let safetyTimer = 0;

    const cleanup = () => {
      window.clearTimeout(safetyTimer);
      clearSharedAudioHandlers(el);
      if (activeObjectUrl === objectUrl) {
        revokeActiveObjectUrl();
      } else {
        URL.revokeObjectURL(objectUrl);
      }
      if (cancelActiveAudioPlayback === abortPlayback) {
        cancelActiveAudioPlayback = null;
      }
    };

    const finish = (ok: boolean, fireOnEnd: boolean) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (fireOnEnd && params.token === speakSeq) {
        params.onEnd?.();
      }
      resolve(ok);
    };

    const abortPlayback = () => {
      finish(true, false);
    };
    cancelActiveAudioPlayback = abortPlayback;

    const notifyStart = () => {
      if (settled || params.token !== speakSeq) return;
      if (!started) {
        started = true;
        sharedAudioUnlocked = true;
        params.onStart?.();
      }
    };

    el.onplay = notifyStart;
    el.onplaying = notifyStart;
    el.onended = () => finish(true, true);
    el.onerror = () => finish(started, started);

    const estimatedMs = Math.max(
      2500,
      Math.round((params.textLength * 110) / Math.max(0.7, params.rate)) + 1800,
    );
    safetyTimer = window.setTimeout(() => {
      finish(started, started);
    }, estimatedMs);

    el.src = objectUrl;
    el.muted = false;
    el.volume = 1;
    try {
      el.currentTime = 0;
    } catch {
      // ignore seeking before metadata loaded
    }

    try {
      const playPromise = el.play();
      if (playPromise && typeof playPromise.then === "function") {
        void playPromise
          .then(() => {
            if (params.token !== speakSeq) {
              try {
                el.pause();
              } catch {
                // ignore
              }
              finish(true, false);
              return;
            }
            notifyStart();
          })
          .catch(() => {
            finish(params.token !== speakSeq, false);
          });
      }
    } catch {
      finish(false, false);
    }
  });
}

async function playWithAudioContext(params: {
  token: number;
  buffer: ArrayBuffer;
  onStart?: () => void;
  onEnd?: () => void;
}): Promise<boolean> {
  if (params.token !== speakSeq) return true;
  const ctx = getAudioCtx();
  if (!ctx) return false;

  try {
    if (ctx.state === "suspended") {
      await ctx.resume();
    }
    if (params.token !== speakSeq) return true;

    const decoded = await ctx.decodeAudioData(params.buffer.slice(0));
    if (params.token !== speakSeq) return true;

    cancelActiveAudioPlayback?.();
    stopActiveBufferSource();

    const source = ctx.createBufferSource();
    source.buffer = decoded;
    source.connect(ctx.destination);
    activeBufferSource = source;

    return await new Promise<boolean>((resolve) => {
      let settled = false;
      let safetyTimer = 0;

      const cleanup = () => {
        window.clearTimeout(safetyTimer);
        if (activeBufferSource === source) {
          activeBufferSource = null;
        }
        source.onended = null;
        try {
          source.disconnect();
        } catch {
          // ignore
        }
        if (cancelActiveAudioPlayback === abortPlayback) {
          cancelActiveAudioPlayback = null;
        }
      };

      const finish = (ok: boolean, fireOnEnd: boolean) => {
        if (settled) return;
        settled = true;
        cleanup();
        if (fireOnEnd && params.token === speakSeq) {
          params.onEnd?.();
        }
        resolve(ok);
      };

      const abortPlayback = () => {
        try {
          source.stop();
        } catch {
          // ignore
        }
        finish(true, false);
      };
      cancelActiveAudioPlayback = abortPlayback;

      source.onended = () => finish(true, true);

      const durationMs = Math.max(1200, Math.round(decoded.duration * 1000) + 1200);
      safetyTimer = window.setTimeout(() => finish(true, true), durationMs);

      source.start(0);
      params.onStart?.();
    });
  } catch {
    return false;
  }
}

async function playAudioBuffer(params: {
  token: number;
  buffer: ArrayBuffer;
  contentType: string;
  textLength: number;
  rate: number;
  onStart?: () => void;
  onEnd?: () => void;
}): Promise<boolean> {
  if (params.token !== speakSeq) return true;
  setAudioSessionType("playback");

  const playedViaEl = await playWithAudioElement(params);
  if (playedViaEl || params.token !== speakSeq) {
    return true;
  }

  return playWithAudioContext({
    token: params.token,
    buffer: params.buffer,
    onStart: params.onStart,
    onEnd: params.onEnd,
  });
}

export function speakMathPrompt(params: {
  text: string;
  rate: number;
  voiceName?: string;
  cloudTtsEnabled?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
}): () => void {
  const token = ++speakSeq;
  cancelActiveAudioPlayback?.();
  cancelActiveAudioPlayback = null;
  if (sharedAudioEl) {
    clearSharedAudioHandlers(sharedAudioEl);
    try {
      sharedAudioEl.pause();
    } catch {
      // ignore pause error
    }
  }
  revokeActiveObjectUrl();
  stopActiveBufferSource();

  const shouldUseCloudTts =
    (Boolean(params.cloudTtsEnabled) || isIosDevice()) && !cloudTtsUnavailable;

  if (!shouldUseCloudTts) {
    return speakBrowserSynthesis({ token, ...params });
  }

  let canceled = false;
  let cancelFallback: (() => void) | null = null;
  const clampedRate = Math.min(2.2, Math.max(0.7, Number(params.rate.toFixed(2))));
  const cacheKey = `${clampedRate}:${params.text}`;

  (async () => {
    try {
      let cached = getCachedTtsAudio(cacheKey);
      if (!cached) {
        const tts = await api.synthesizeCloudTts({
          text: params.text,
          rate: clampedRate,
        });
        if (canceled || token !== speakSeq) return;

        if (!tts.available) {
          cloudTtsUnavailable = true;
          cancelFallback = speakBrowserSynthesis({ token, ...params });
          return;
        }

        if (tts.audioBase64) {
          cached = {
            buffer: base64ToArrayBuffer(tts.audioBase64),
            contentType: tts.contentType ?? "audio/mpeg",
          };
        } else if (tts.mediaUrl) {
          const headers = await getAuthHeaders();
          const mediaRes = await fetch(tts.mediaUrl, { headers });
          if (!mediaRes.ok || canceled || token !== speakSeq) {
            cancelFallback = speakBrowserSynthesis({ token, ...params });
            return;
          }
          cached = {
            buffer: await mediaRes.arrayBuffer(),
            contentType: mediaRes.headers.get("content-type") ?? "audio/mpeg",
          };
        } else {
          cancelFallback = speakBrowserSynthesis({ token, ...params });
          return;
        }

        if (canceled || token !== speakSeq) return;
        setCachedTtsAudio(cacheKey, cached);
      }

      const played = await playAudioBuffer({
        token,
        buffer: cached.buffer,
        contentType: cached.contentType,
        textLength: params.text.length,
        rate: clampedRate,
        onStart: params.onStart,
        onEnd: params.onEnd,
      });

      if (!played && !canceled && token === speakSeq) {
        if (hasSpeechSynthesis()) {
          cancelFallback = speakBrowserSynthesis({ token, ...params });
        } else {
          params.onError?.(
            "Audio playback was blocked on this device. Tap Repeat or Test Voice to enable sound.",
          );
          params.onEnd?.();
        }
      }
    } catch {
      if (!canceled && token === speakSeq) {
        cancelFallback = speakBrowserSynthesis({ token, ...params });
      }
    }
  })();

  return () => {
    canceled = true;
    cancelFallback?.();
    if (token === speakSeq) {
      stopSpeaking();
    }
  };
}

export function unlockAudioAndSpeechOnGesture(options?: {
  primeSpeech?: boolean;
}): void {
  setAudioSessionType("playback");

  const ctx = getAudioCtx();
  if (ctx && !audioCtxPrimed) {
    try {
      const buf = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(ctx.destination);
      src.start(0);
      audioCtxPrimed = true;
    } catch {
      // ignore AudioContext prime error
    }
  }

  const el = getSharedAudioEl();
  if (el && !sharedAudioUnlocked && el.paused) {
    try {
      el.src = getSilentWavDataUri();
      el.muted = false;
      el.volume = 1;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.then === "function") {
        void playPromise
          .then(() => {
            sharedAudioUnlocked = true;
          })
          .catch(() => {
            // Will retry on next user gesture or use AudioContext fallback
          });
      } else {
        sharedAudioUnlocked = true;
      }
    } catch {
      // ignore HTMLAudioElement unlock error
    }
  }

  if (hasSpeechSynthesis()) {
    try {
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
      if (
        options?.primeSpeech &&
        !speechPrimed &&
        !cloudTtsUnavailable &&
        !window.speechSynthesis.speaking &&
        !window.speechSynthesis.pending
      ) {
        const prime = new SpeechSynthesisUtterance(" ");
        prime.lang = "en-US";
        prime.volume = 0;
        prime.rate = 2;
        activeUtterance = prime;
        prime.onend = () => {
          if (activeUtterance === prime) activeUtterance = null;
        };
        prime.onerror = () => {
          if (activeUtterance === prime) activeUtterance = null;
        };
        speechPrimed = true;
        window.speechSynthesis.speak(prime);
      }
    } catch {
      // ignore iOS WebKit resume quirk
    }
  }
}

export type AudioCueType =
  | "hit"
  | "hit_streak"
  | "slow"
  | "miss"
  | "skip"
  | "key"
  | "backspace"
  | "reject"
  | "tick";

export function triggerHaptic(pattern: number | number[] = 8): void {
  if (typeof navigator === "undefined" || typeof navigator.vibrate !== "function") {
    return;
  }
  try {
    navigator.vibrate(pattern);
  } catch {
    // ignore unsupported vibration context
  }
}

export function playCue(type: AudioCueType, enabled: boolean): void {
  if (!enabled) return;
  const ctx = getAudioCtx();
  if (!ctx) return;

  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(ctx.destination);

  if (type === "key") {
    osc.type = "sine";
    osc.frequency.setValueAtTime(740, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.02);
    gain.gain.setValueAtTime(0.024, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.022);
    osc.start(now);
    osc.stop(now + 0.025);
  } else if (type === "backspace") {
    osc.type = "sine";
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.026);
    gain.gain.setValueAtTime(0.028, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
    osc.start(now);
    osc.stop(now + 0.032);
  } else if (type === "reject") {
    osc.type = "triangle";
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(130, now + 0.05);
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.start(now);
    osc.stop(now + 0.06);
  } else if (type === "hit") {
    osc.type = "sine";
    osc.frequency.setValueAtTime(660, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.06);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.start(now);
    osc.stop(now + 0.095);
  } else if (type === "hit_streak") {
    osc.type = "sine";
    osc.frequency.setValueAtTime(740, now);
    osc.frequency.exponentialRampToValueAtTime(1046, now + 0.075);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.start(now);
    osc.stop(now + 0.1);
  } else if (type === "slow") {
    osc.type = "sine";
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(587, now + 0.07);
    gain.gain.setValueAtTime(0.045, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.start(now);
    osc.stop(now + 0.105);
  } else if (type === "skip") {
    osc.type = "sine";
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(300, now + 0.055);
    gain.gain.setValueAtTime(0.032, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.start(now);
    osc.stop(now + 0.075);
  } else if (type === "miss") {
    osc.type = "triangle";
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(145, now + 0.14);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.start(now);
    osc.stop(now + 0.17);
  } else {
    osc.type = "sine";
    osc.frequency.setValueAtTime(520, now);
    gain.gain.setValueAtTime(0.03, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.start(now);
    osc.stop(now + 0.055);
  }
}
