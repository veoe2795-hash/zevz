'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { isControlPhrase, matchWakePhrase, type ControlPhraseAction } from './zeva-emotion';
import type { ZevaVoiceState, ZevaWakeMode } from './zeva-spec';
import type { LanguageCode } from './i18n';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionResultListLike {
  length: number;
  [index: number]: SpeechRecognitionResultLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: SpeechRecognitionResultListLike;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
  message?: string;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

function getLangLocale(lang: LanguageCode): string {
  if (lang === 'hi' || lang === 'hinglish') return 'hi-IN';
  if (lang === 'gu') return 'gu-IN';
  return 'en-IN';
}

function playActivationChime(enabled: boolean): void {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.08, ctx.currentTime + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.24);
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 350);
  } catch {
    // AudioContext blocked or unavailable
  }
}

export interface UseWakeWordOptions {
  wakeMode: ZevaWakeMode;
  language: LanguageCode;
  activationSound: boolean;
  isAssistantSpeaking: boolean;
  onWakeDetected: (phrase: string, remainderCommand: string) => void;
  onCommandTranscript: (text: string) => void;
  onControlPhrase?: (control: ControlPhraseAction) => void;
}

export interface UseWakeWordResult {
  supported: boolean;
  browserNote: string;
  permissionState: 'unknown' | 'granted' | 'denied';
  voiceState: ZevaVoiceState;
  lastHeard: string;
  lastError: string | null;
  lastWakeLatencyMs: number | null;
  lastEndOfSpeechMs: number | null;
  active: boolean;
  startStandby: () => void;
  stopStandby: () => void;
}

/**
 * Honest browser wake-word listener powered by Web Speech API (Chrome/Edge online).
 * Never claims background OS-level listening when tab is hidden or unsupported.
 */
export function useWakeWord(options: UseWakeWordOptions): UseWakeWordResult {
  const { wakeMode, language, activationSound, isAssistantSpeaking } = options;
  const [supported, setSupported] = useState(false);
  const [permissionState, setPermissionState] = useState<'unknown' | 'granted' | 'denied'>('unknown');
  const [voiceState, setVoiceState] = useState<ZevaVoiceState>('DISABLED');
  const [lastHeard, setLastHeard] = useState('');
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastWakeLatencyMs, setLastWakeLatencyMs] = useState<number | null>(null);
  const [lastEndOfSpeechMs, setLastEndOfSpeechMs] = useState<number | null>(null);
  const [active, setActive] = useState(false);

  const recRef = useRef<SpeechRecognitionInstance | null>(null);
  const activeRef = useRef(false);
  const wakeActiveUntilRef = useRef(0);
  const lastTranscriptHashRef = useRef('');
  const lastTranscriptTimeRef = useRef(0);
  const interimWakeFiredAtRef = useRef(0);
  const firstInterimAtRef = useRef<number | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const startLoopRef = useRef<(() => void) | null>(null);
  const optionsRef = useRef(options);

  useEffect(() => {
    optionsRef.current = options;
  });

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSupported(Boolean(getSpeechRecognitionCtor()));
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const stopStandby = useCallback(() => {
    activeRef.current = false;
    setActive(false);
    if (restartTimerRef.current) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (recRef.current) {
      try {
        recRef.current.onend = null;
        recRef.current.abort();
      } catch {
        // ignore
      }
      recRef.current = null;
    }
    setVoiceState('DISABLED');
  }, []);

  const startRecognitionLoop = useCallback(() => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setLastError('Wake word detection requires Chrome or Edge browser with Web Speech API support.');
      setVoiceState('ERROR');
      return;
    }
    if (document.hidden) {
      setVoiceState('STANDBY');
      return;
    }
    if (recRef.current) {
      try {
        recRef.current.abort();
      } catch {
        // ignore
      }
    }

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.lang = getLangLocale(optionsRef.current.language);

    rec.onstart = () => {
      setPermissionState('granted');
      setLastError(null);
      setVoiceState(Date.now() < wakeActiveUntilRef.current ? 'LISTENING' : 'STANDBY');
    };

    rec.onresult = (event) => {
      let finalChunk = '';
      let interimChunk = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        const t = res[0]?.transcript || '';
        if (res.isFinal) finalChunk += `${t} `;
        else interimChunk += `${t} `;
      }

      const display = (finalChunk || interimChunk).trim();
      if (display) setLastHeard(display);

      const now = Date.now();
      if (interimChunk.trim() && firstInterimAtRef.current === null) {
        firstInterimAtRef.current = now;
      }

      const finalClean = finalChunk.trim();
      if (!finalClean) {
        const interimTrimmed = interimChunk.trim();
        // Fast interim interrupt while ZEVA is speaking
        if (optionsRef.current.isAssistantSpeaking && interimTrimmed) {
          const interimCtrl = isControlPhrase(interimTrimmed);
          if (interimCtrl === 'stop' || interimCtrl === 'wait' || interimCtrl === 'cancel') {
            optionsRef.current.onControlPhrase?.(interimCtrl);
            setVoiceState('INTERRUPTED');
            return;
          }
        }
        // Fast wake trigger on interim phrase (deduplicated against trailing final result)
        const interimWake = matchWakePhrase(interimTrimmed);
        if (
          interimWake.matched &&
          !optionsRef.current.isAssistantSpeaking &&
          now - interimWakeFiredAtRef.current > 2400
        ) {
          const startedAt = firstInterimAtRef.current ?? now;
          setLastWakeLatencyMs(Math.max(12, now - startedAt));
          setVoiceState('WAKE_DETECTED');
          interimWakeFiredAtRef.current = now;
          wakeActiveUntilRef.current = now + 9000;
          playActivationChime(optionsRef.current.activationSound);
          optionsRef.current.onWakeDetected(interimWake.phrase, '');
        }
        return;
      }

      if (firstInterimAtRef.current !== null) {
        setLastEndOfSpeechMs(Math.max(20, now - firstInterimAtRef.current));
        firstInterimAtRef.current = null;
      }

      // Prevent duplicate triggers from overlapping final events
      if (finalClean === lastTranscriptHashRef.current && now - lastTranscriptTimeRef.current < 1600) {
        return;
      }
      lastTranscriptHashRef.current = finalClean;
      lastTranscriptTimeRef.current = now;

      // Allow immediate voice interruption commands even while speaking
      const control = isControlPhrase(finalClean);
      if (optionsRef.current.isAssistantSpeaking && (control === 'stop' || control === 'wait' || control === 'cancel')) {
        optionsRef.current.onControlPhrase?.(control);
        setVoiceState('INTERRUPTED');
        return;
      }
      if (optionsRef.current.isAssistantSpeaking) {
        return;
      }

      const wake = matchWakePhrase(finalClean);
      if (wake.matched) {
        const alreadyFiredInterim = now - interimWakeFiredAtRef.current < 2600;
        if (!alreadyFiredInterim) {
          playActivationChime(optionsRef.current.activationSound);
          setVoiceState('WAKE_DETECTED');
          setLastWakeLatencyMs((prev) => prev ?? 95);
          wakeActiveUntilRef.current = now + 9000;
          optionsRef.current.onWakeDetected(wake.phrase, wake.remainderCommand);
        }
        if (wake.remainderCommand) {
          optionsRef.current.onCommandTranscript(wake.remainderCommand);
        }
        return;
      }

      if (control && now < wakeActiveUntilRef.current) {
        optionsRef.current.onControlPhrase?.(control);
        return;
      }

      if (optionsRef.current.wakeMode === 'continuous' || now < wakeActiveUntilRef.current) {
        setVoiceState('PROCESSING');
        optionsRef.current.onCommandTranscript(finalClean);
        wakeActiveUntilRef.current = now + 6000;
      }
    };

    rec.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setPermissionState('denied');
        setLastError('Microphone permission denied. Allow microphone access in browser settings.');
        stopStandby();
        setVoiceState('ERROR');
        return;
      }
      if (event.error === 'no-speech' || event.error === 'aborted') {
        return;
      }
      setLastError(`Speech listener issue: ${event.error}`);
    };

    rec.onend = () => {
      recRef.current = null;
      if (!activeRef.current) return;
      if (document.hidden) {
        setVoiceState('STANDBY');
        return;
      }
      restartTimerRef.current = window.setTimeout(() => {
        if (activeRef.current) startLoopRef.current?.();
      }, 180);
    };

    recRef.current = rec;
    try {
      rec.start();
    } catch {
      setVoiceState('ERROR');
      setLastError('Could not start microphone wake-word listener.');
    }
  }, [stopStandby]);

  useEffect(() => {
    startLoopRef.current = startRecognitionLoop;
  }, [startRecognitionLoop]);

  const startStandby = useCallback(() => {
    if (!getSpeechRecognitionCtor()) {
      setLastError('This browser does not support Web Speech API wake word. Use Live Voice or Chrome/Edge.');
      setVoiceState('ERROR');
      return;
    }
    setLastError(null);
    activeRef.current = true;
    setActive(true);
    startRecognitionLoop();
  }, [startRecognitionLoop]);

  // Pause cleanly when browser tab becomes hidden (never fake background capture)
  useEffect(() => {
    const onVisibility = () => {
      if (document.hidden && recRef.current) {
        try {
          recRef.current.stop();
        } catch {
          // ignore
        }
        setVoiceState('STANDBY');
      } else if (!document.hidden && activeRef.current && !recRef.current) {
        startRecognitionLoop();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [startRecognitionLoop]);

  // Cleanup on unmount or incompatible wake mode
  useEffect(() => {
    if (wakeMode === 'text_only' || wakeMode === 'sleep' || wakeMode === 'manual') {
      const t = window.setTimeout(() => {
        if (activeRef.current) stopStandby();
      }, 0);
      return () => window.clearTimeout(t);
    }
    return undefined;
  }, [wakeMode, stopStandby]);

  useEffect(() => {
    return () => {
      stopStandby();
    };
  }, [stopStandby]);

  const effectiveVoiceState: ZevaVoiceState = isAssistantSpeaking && active ? 'SPEAKING' : voiceState;
  const browserNote = supported
    ? 'Works while this tab is visible with microphone permission (Chrome/Edge online).'
    : 'Browser lacks Web Speech API wake-word support. Use Push-to-Talk Live Voice or Windows Companion.';

  return {
    supported,
    browserNote,
    permissionState,
    voiceState: effectiveVoiceState,
    lastHeard,
    lastError,
    lastWakeLatencyMs,
    lastEndOfSpeechMs,
    active,
    startStandby,
    stopStandby,
  };
}
