'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AgentState,
  AllowedApp,
  AllowedShape,
  CompanionConfig,
  SearchSource,
} from './agent-types';

export interface LiveActionEvent {
  kind: 'open_app' | 'paint_draw' | 'open_google_search' | 'open_downloads_video' | 'read_screen';
  app?: AllowedApp;
  shape?: AllowedShape;
  query?: string;
  videoName?: string;
  summary: string;
  sources?: SearchSource[];
}

export interface LiveSearchEvent {
  query: string;
  summary: string;
  sources: SearchSource[];
  unavailable: boolean;
}

export interface VoiceLatencyMetrics {
  wsConnectMs: number | null;
  wsRttMs: number | null;
  firstTokenMs: number | null;
  firstAudioMs: number | null;
  totalResponseMs: number | null;
  lastInterruptMs: number | null;
  turnCount: number;
}

interface UseGeminiLiveOptions {
  config: CompanionConfig;
  personality?: string;
  customInstructions?: string;
  bargeInEnabled?: boolean;
  onInputTranscript: (text: string) => void;
  onOutputTranscript: (text: string) => void;
  onActionRequest: (event: LiveActionEvent) => void;
  onSearchResult: (event: LiveSearchEvent) => void;
  onError: (message: string, code?: string) => void;
}

function floatToPcm16Base64(input: Float32Array): string {
  const buffer = new ArrayBuffer(input.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < input.length; i++) {
    const sample = Math.max(-1, Math.min(1, input[i]));
    view.setInt16(i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64Pcm24kToFloat32(base64: string): Float32Array {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
  const view = new DataView(bytes.buffer);
  const samples = Math.floor(len / 2);
  const out = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    out[i] = view.getInt16(i * 2, true) / 32768;
  }
  return out;
}

function computeRms(data: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    sum += data[i] * data[i];
  }
  return Math.sqrt(sum / Math.max(1, data.length));
}

export function useGeminiLive({
  config,
  personality,
  customInstructions,
  bargeInEnabled = true,
  onInputTranscript,
  onOutputTranscript,
  onActionRequest,
  onSearchResult,
  onError,
}: UseGeminiLiveOptions) {
  const [connected, setConnected] = useState(false);
  const [state, setState] = useState<AgentState>('offline');
  const [muted, setMuted] = useState(false);
  const [paused, setPaused] = useState(false);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [voiceMetrics, setVoiceMetrics] = useState<VoiceLatencyMetrics>({
    wsConnectMs: null,
    wsRttMs: null,
    firstTokenMs: null,
    firstAudioMs: null,
    totalResponseMs: null,
    lastInterruptMs: null,
    turnCount: 0,
  });
  const [reconnectCount, setReconnectCount] = useState(0);
  const [activeModel, setActiveModel] = useState<string>('gemini-4-live');

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const scheduledSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const nextStartTimeRef = useRef<number>(0);

  const manualStopRef = useRef<boolean>(false);
  const mutedRef = useRef<boolean>(false);
  const pausedRef = useRef<boolean>(false);
  const isSpeakingRef = useRef<boolean>(false);
  const echoGuardRef = useRef<boolean>(config.echoGuard);
  const micSensitivityRef = useRef<number>(config.micSensitivity);
  const silenceDurationRef = useRef<number>(config.silenceDurationMs);
  const reconnectAttemptRef = useRef<number>(0);
  const reconnectTimerRef = useRef<number | null>(null);
  const interruptedTimerRef = useRef<number | null>(null);
  const lastVoiceDetectedAtRef = useRef<number>(0);
  const wasStreamingVoiceRef = useRef<boolean>(false);
  const preRollRef = useRef<string[]>([]);
  const bargeInFramesRef = useRef<number>(0);
  const startSessionRef = useRef<((isReconnect: boolean) => Promise<void>) | null>(null);

  const audioLevelRef = useRef<number>(0);
  const outputLevelRef = useRef<number>(0);
  const wsStartedAtRef = useRef<number>(0);
  const turnStartedAtRef = useRef<number | null>(null);
  const gotFirstTokenRef = useRef<boolean>(false);
  const gotFirstAudioRef = useRef<boolean>(false);
  const bargeInEnabledRef = useRef<boolean>(bargeInEnabled);
  const personalityRef = useRef<string | undefined>(personality);
  const customInstructionsRef = useRef<string | undefined>(customInstructions);
  const configRef = useRef<CompanionConfig>(config);
  const callbacksRef = useRef({
    onInputTranscript,
    onOutputTranscript,
    onActionRequest,
    onSearchResult,
    onError,
  });

  useEffect(() => {
    configRef.current = config;
    echoGuardRef.current = config.echoGuard;
    micSensitivityRef.current = Math.max(0.01, Math.min(0.25, config.micSensitivity));
    silenceDurationRef.current = Math.max(450, Math.min(2500, config.silenceDurationMs));
  }, [config]);

  useEffect(() => {
    bargeInEnabledRef.current = bargeInEnabled;
    personalityRef.current = personality;
    customInstructionsRef.current = customInstructions;
  }, [bargeInEnabled, personality, customInstructions]);

  useEffect(() => {
    callbacksRef.current = {
      onInputTranscript,
      onOutputTranscript,
      onActionRequest,
      onSearchResult,
      onError,
    };
  }, [onInputTranscript, onOutputTranscript, onActionRequest, onSearchResult, onError]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const clearScheduledAudio = useCallback(() => {
    const nodes = scheduledSourcesRef.current;
    scheduledSourcesRef.current = [];
    for (const node of nodes) {
      try {
        node.onended = null;
        node.stop();
        node.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
    isSpeakingRef.current = false;
    outputLevelRef.current = 0;
  }, []);

  const teardownMedia = useCallback(() => {
    if (processorRef.current) {
      try {
        processorRef.current.onaudioprocess = null;
        processorRef.current.disconnect();
      } catch {
        // Ignore
      }
      processorRef.current = null;
    }
    if (sourceRef.current) {
      try {
        sourceRef.current.disconnect();
      } catch {
        // Ignore
      }
      sourceRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close().catch(() => {});
      inputCtxRef.current = null;
    }
    audioLevelRef.current = 0;
  }, []);

  const playChunk = useCallback((base64: string) => {
    if (pausedRef.current) return;
    let ctx = outputCtxRef.current;
    if (!ctx || ctx.state === 'closed') {
      ctx = new AudioContext({ sampleRate: 24000 });
      outputCtxRef.current = ctx;
      nextStartTimeRef.current = ctx.currentTime;
    }
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    const samples = base64Pcm24kToFloat32(base64);
    if (samples.length === 0) return;

    const buffer = ctx.createBuffer(1, samples.length, 24000);
    buffer.getChannelData(0).set(samples);

    const rms = computeRms(samples);
    outputLevelRef.current = Math.min(1, rms * 3.8);

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);

    const now = ctx.currentTime;
    const startAt = Math.max(now + 0.015, nextStartTimeRef.current);
    nextStartTimeRef.current = startAt + buffer.duration;

    isSpeakingRef.current = true;
    setState('speaking');

    src.onended = () => {
      const list = scheduledSourcesRef.current;
      const idx = list.indexOf(src);
      if (idx >= 0) list.splice(idx, 1);
      if (list.length === 0) {
        isSpeakingRef.current = false;
        outputLevelRef.current = 0;
        setState((prev) => (prev === 'speaking' ? (pausedRef.current ? 'paused' : 'listening') : prev));
      }
    };

    scheduledSourcesRef.current.push(src);
    src.start(startAt);
  }, []);

  const handleInterrupted = useCallback(() => {
    const start = performance.now();
    clearScheduledAudio();
    setState('interrupted');
    setVoiceMetrics((prev) => ({
      ...prev,
      lastInterruptMs: Math.max(1, Math.round(performance.now() - start)),
    }));
    if (interruptedTimerRef.current) window.clearTimeout(interruptedTimerRef.current);
    interruptedTimerRef.current = window.setTimeout(() => {
      setState((prev) => (prev === 'interrupted' ? (pausedRef.current ? 'paused' : 'listening') : prev));
    }, 550);
  }, [clearScheduledAudio]);

  const stopSession = useCallback(
    (finalState: AgentState = 'offline') => {
      manualStopRef.current = true;
      setPaused(false);
      pausedRef.current = false;
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (interruptedTimerRef.current) {
        window.clearTimeout(interruptedTimerRef.current);
        interruptedTimerRef.current = null;
      }
      reconnectAttemptRef.current = 0;
      setReconnectCount(0);

      clearScheduledAudio();
      if (wsRef.current) {
        try {
          wsRef.current.onclose = null;
          wsRef.current.close(1000, 'User stopped');
        } catch {
          // Ignore
        }
        wsRef.current = null;
      }
      teardownMedia();
      if (outputCtxRef.current) {
        void outputCtxRef.current.close().catch(() => {});
        outputCtxRef.current = null;
      }
      setConnected(false);
      setState(finalState);
    },
    [clearScheduledAudio, teardownMedia]
  );

  const startSessionInternal = useCallback(
    async (_isReconnect: boolean) => {
      const cfg = configRef.current;
      manualStopRef.current = false;
      setPaused(false);
      pausedRef.current = false;
      setState('connecting');

      if (!streamRef.current) {
        try {
          if (!navigator.mediaDevices?.getUserMedia) {
            throw new Error('This browser does not support continuous microphone streaming.');
          }
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: cfg.echoCancellation,
              noiseSuppression: cfg.noiseSuppression,
              autoGainControl: true,
              channelCount: 1,
            },
          });
          streamRef.current = stream;
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.name === 'NotAllowedError'
                ? 'Microphone permission was denied. Allow microphone access in your browser settings and try again.'
                : err.message
              : 'Could not access microphone.';
          callbacksRef.current.onError(msg, 'MIC_ERROR');
          setState('offline');
          return;
        }
      }

      if (!outputCtxRef.current || outputCtxRef.current.state === 'closed') {
        outputCtxRef.current = new AudioContext({ sampleRate: 24000 });
      }
      if (outputCtxRef.current.state === 'suspended') {
        await outputCtxRef.current.resume().catch(() => {});
      }
      nextStartTimeRef.current = outputCtxRef.current.currentTime;

      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const qs = new URLSearchParams({
        voice: cfg.voiceName,
        style: cfg.voiceStyle,
        length: cfg.answerLength,
        lang: cfg.language,
      });
      if (personalityRef.current) qs.set('personality', personalityRef.current);
      if (customInstructionsRef.current) qs.set('custom', customInstructionsRef.current.slice(0, 600));
      wsStartedAtRef.current = performance.now();
      const ws = new WebSocket(`${proto}//${window.location.host}/api/live-ws?${qs.toString()}`);
      wsRef.current = ws;

      const connectTimer = window.setTimeout(() => {
        if (ws.readyState !== WebSocket.OPEN) {
          ws.close();
          callbacksRef.current.onError(
            'Gemini Live connection timed out. Check your network and try again.',
            'WS_TIMEOUT'
          );
        }
      }, 15000);

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(event.data as string) as Record<string, unknown>;
        } catch {
          return;
        }

        if (msg.type === 'connected') {
          window.clearTimeout(connectTimer);
          const connectMs = wsStartedAtRef.current ? Math.round(performance.now() - wsStartedAtRef.current) : null;
          if (connectMs !== null) {
            setVoiceMetrics((prev) => ({ ...prev, wsConnectMs: connectMs }));
          }
          reconnectAttemptRef.current = 0;
          setReconnectCount(0);
          setConnected(true);
          if (typeof msg.model === 'string') setActiveModel(msg.model);
          setState('listening');
          // Measure initial WebSocket RTT right after connect
          try {
            ws.send(JSON.stringify({ type: 'ping', clientTs: performance.now() }));
          } catch {
            // ignore
          }

          if (streamRef.current && !inputCtxRef.current) {
            const inputCtx = new AudioContext({ sampleRate: 16000 });
            inputCtxRef.current = inputCtx;
            const source = inputCtx.createMediaStreamSource(streamRef.current);
            sourceRef.current = source;
            // 1024-sample frame @ 16 kHz = 64 ms latency (halved from 128 ms)
            const processor = inputCtx.createScriptProcessor(1024, 1, 1);
            processorRef.current = processor;

            processor.onaudioprocess = (e) => {
              const activeWs = wsRef.current;
              if (activeWs?.readyState !== WebSocket.OPEN) return;
              const samples = e.inputBuffer.getChannelData(0);
              const rms = computeRms(samples);
              const suppressed = mutedRef.current || pausedRef.current;
              audioLevelRef.current = suppressed ? 0 : Math.min(1, rms * 5.2);

              if (suppressed) {
                wasStreamingVoiceRef.current = false;
                preRollRef.current = [];
                return;
              }

              const sens = micSensitivityRef.current;
              const nowMs = Date.now();
              if (rms > sens) {
                lastVoiceDetectedAtRef.current = nowMs;
              }

              // Echo Guard: while assistant speaks, suppress quiet speaker bleed
              // and trigger barge-in only on strong deliberate user speech (when allowed).
              const bargeThreshold = Math.max(sens * 1.9, 0.085);
              if (isSpeakingRef.current && echoGuardRef.current) {
                if (bargeInEnabledRef.current && rms > bargeThreshold) {
                  bargeInFramesRef.current += 1;
                  if (bargeInFramesRef.current >= 2) {
                    bargeInFramesRef.current = 0;
                    handleInterrupted();
                    activeWs.send(
                      JSON.stringify({ type: 'audio', data: floatToPcm16Base64(samples) })
                    );
                    wasStreamingVoiceRef.current = true;
                  }
                } else {
                  bargeInFramesRef.current = 0;
                }
                return;
              }

              bargeInFramesRef.current = 0;

              const shouldStream =
                nowMs - lastVoiceDetectedAtRef.current <= silenceDurationRef.current || rms > sens;
              const encoded = floatToPcm16Base64(samples);

              if (shouldStream) {
                // Flush 2-frame (128 ms) pre-roll buffer when speech begins so opening syllables aren't clipped
                if (!wasStreamingVoiceRef.current && preRollRef.current.length > 0) {
                  for (const prior of preRollRef.current) {
                    activeWs.send(JSON.stringify({ type: 'audio', data: prior }));
                  }
                  preRollRef.current = [];
                }
                wasStreamingVoiceRef.current = true;
                activeWs.send(JSON.stringify({ type: 'audio', data: encoded }));
              } else {
                wasStreamingVoiceRef.current = false;
                preRollRef.current.push(encoded);
                if (preRollRef.current.length > 2) preRollRef.current.shift();
              }
            };

            source.connect(processor);
            processor.connect(inputCtx.destination);
          }
        } else if (msg.type === 'pong' && typeof msg.clientTs === 'number') {
          const rtt = Math.max(1, Math.round(performance.now() - msg.clientTs));
          setVoiceMetrics((prev) => ({ ...prev, wsRttMs: rtt }));
        } else if (msg.type === 'audio' && typeof msg.data === 'string') {
          if (typeof msg.firstAudioMs === 'number') {
            gotFirstAudioRef.current = true;
            setLatencyMs(msg.firstAudioMs);
            setVoiceMetrics((prev) => ({ ...prev, firstAudioMs: msg.firstAudioMs as number }));
          } else if (turnStartedAtRef.current !== null && !gotFirstAudioRef.current) {
            gotFirstAudioRef.current = true;
            const faMs = Math.round(performance.now() - turnStartedAtRef.current);
            setLatencyMs(faMs);
            setVoiceMetrics((prev) => ({ ...prev, firstAudioMs: faMs }));
          }
          playChunk(msg.data);
        } else if (msg.type === 'input_transcript' && typeof msg.text === 'string') {
          if (turnStartedAtRef.current === null) {
            turnStartedAtRef.current = performance.now();
            gotFirstTokenRef.current = false;
            gotFirstAudioRef.current = false;
          }
          callbacksRef.current.onInputTranscript(msg.text);
        } else if (msg.type === 'output_transcript' && typeof msg.text === 'string') {
          if (typeof msg.firstTokenMs === 'number' && !gotFirstTokenRef.current) {
            gotFirstTokenRef.current = true;
            setVoiceMetrics((prev) => ({ ...prev, firstTokenMs: msg.firstTokenMs as number }));
          } else if (turnStartedAtRef.current !== null && !gotFirstTokenRef.current) {
            gotFirstTokenRef.current = true;
            const ftMs = Math.round(performance.now() - turnStartedAtRef.current);
            setVoiceMetrics((prev) => ({ ...prev, firstTokenMs: ftMs }));
          }
          callbacksRef.current.onOutputTranscript(msg.text);
        } else if (msg.type === 'interrupted') {
          handleInterrupted();
        } else if (msg.type === 'turn_complete') {
          if (turnStartedAtRef.current !== null) {
            const totalMs = Math.round(performance.now() - turnStartedAtRef.current);
            turnStartedAtRef.current = null;
            gotFirstTokenRef.current = false;
            gotFirstAudioRef.current = false;
            setVoiceMetrics((prev) => ({
              ...prev,
              totalResponseMs: totalMs,
              turnCount: prev.turnCount + 1,
            }));
          }
          if (!isSpeakingRef.current) {
            setState(pausedRef.current ? 'paused' : 'listening');
          }
        } else if (msg.type === 'action_request' && msg.action) {
          callbacksRef.current.onActionRequest(msg.action as LiveActionEvent);
        } else if (msg.type === 'search_started') {
          setState('working');
        } else if (msg.type === 'search_result') {
          callbacksRef.current.onSearchResult({
            query: String(msg.query || ''),
            summary: String(msg.summary || ''),
            sources: Array.isArray(msg.sources) ? (msg.sources as SearchSource[]) : [],
            unavailable: Boolean(msg.unavailable),
          });
        } else if (msg.type === 'error') {
          window.clearTimeout(connectTimer);
          callbacksRef.current.onError(
            String(msg.message || 'Live voice error occurred.'),
            typeof msg.code === 'string' ? msg.code : undefined
          );
        }
      };

      ws.onerror = () => {
        window.clearTimeout(connectTimer);
        if (!manualStopRef.current) {
          callbacksRef.current.onError(
            'WebSocket connection to the live voice server encountered an error.',
            'WS_ERROR'
          );
        }
      };

      ws.onclose = () => {
        window.clearTimeout(connectTimer);
        setConnected(false);
        clearScheduledAudio();

        if (manualStopRef.current) {
          return;
        }

        if (reconnectAttemptRef.current < 3) {
          const attempt = reconnectAttemptRef.current + 1;
          reconnectAttemptRef.current = attempt;
          setReconnectCount(attempt);
          setState('connecting');
          const delay = Math.min(4000, 900 * Math.pow(2, attempt - 1));
          reconnectTimerRef.current = window.setTimeout(() => {
            if (!manualStopRef.current) {
              void startSessionRef.current?.(true);
            }
          }, delay);
        } else {
          teardownMedia();
          setState('offline');
          callbacksRef.current.onError(
            'Live voice session disconnected after 3 reconnect attempts. Press Start Agent to reconnect.',
            'WS_CLOSED'
          );
        }
      };
    },
    [clearScheduledAudio, handleInterrupted, playChunk, teardownMedia]
  );

  useEffect(() => {
    startSessionRef.current = startSessionInternal;
  }, [startSessionInternal]);

  const startSession = useCallback(() => {
    void startSessionInternal(false);
  }, [startSessionInternal]);

  const togglePause = useCallback(() => {
    setPaused((prev) => {
      const next = !prev;
      pausedRef.current = next;
      if (next) {
        clearScheduledAudio();
        setState('paused');
      } else {
        setState((cur) => (connected ? 'listening' : cur));
      }
      return next;
    });
  }, [clearScheduledAudio, connected]);

  const sendText = useCallback((text: string): boolean => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    setPaused(false);
    pausedRef.current = false;
    turnStartedAtRef.current = performance.now();
    gotFirstTokenRef.current = false;
    gotFirstAudioRef.current = false;
    setState('thinking');
    ws.send(JSON.stringify({ type: 'text', text }));
    return true;
  }, []);

  const updateContext = useCallback(
    (next: {
      voiceStyle: string;
      answerLength: string;
      language: string;
      personality?: string;
      customInstructions?: string;
    }) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      ws.send(
        JSON.stringify({
          type: 'update_context',
          voiceStyle: next.voiceStyle,
          answerLength: next.answerLength,
          language: next.language,
          personality: next.personality,
          customInstructions: next.customInstructions,
        })
      );
    },
    []
  );

  const measurePing = useCallback(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    ws.send(JSON.stringify({ type: 'ping', clientTs: performance.now() }));
  }, []);

  const resetMetrics = useCallback(() => {
    setLatencyMs(null);
    setVoiceMetrics({
      wsConnectMs: null,
      wsRttMs: null,
      firstTokenMs: null,
      firstAudioMs: null,
      totalResponseMs: null,
      lastInterruptMs: null,
      turnCount: 0,
    });
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => !prev);
  }, []);

  useEffect(() => {
    return () => {
      stopSession('offline');
    };
  }, [stopSession]);

  return {
    connected,
    state,
    muted,
    paused,
    latencyMs,
    voiceMetrics,
    reconnectCount,
    activeModel,
    audioLevelRef,
    outputLevelRef,
    startSession,
    stopSession,
    togglePause,
    sendText,
    updateContext,
    toggleMute,
    measurePing,
    resetMetrics,
    interruptPlayback: handleInterrupted,
  };
}
