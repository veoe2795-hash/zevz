'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Activity,
  AppWindow,
  Bell,
  BookOpen,
  Bot,
  Calculator,
  Code2,
  Compass,
  Cpu,
  Download,
  ExternalLink,
  FileText,
  Gauge,
  Globe,
  HelpCircle,
  History,
  Home,
  Languages,
  Laptop,
  Menu,
  MessageSquare,
  Mic,
  MicOff,
  Monitor,
  Moon,
  Move,
  OctagonAlert,
  Palette,
  Pause,
  Play,
  Plug,
  Puzzle,
  RefreshCw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Square,
  Sun,
  Volume2,
  X,
} from 'lucide-react';
import Markdown from 'react-markdown';
import {
  QUICK_COMMANDS,
  VOICE_STYLE_OPTIONS,
  type ActionType,
  type AgentPlanResponse,
  type CompanionConfig,
  type CompanionConnectionResult,
  type PendingDesktopAction,
  type SearchSource,
  type TaskHistoryItem,
  type TaskStatus,
} from '@/lib/agent-types';
import {
  sendCompanionAction,
  sendCompanionEmergencyStop,
  syncZevaPrefsToCompanion,
  testCompanionConnection,
  unpairCompanion,
  type CompanionActionPayload,
} from '@/lib/companion-client';
import { UI_STRINGS, type LanguageCode } from '@/lib/i18n';
import {
  formatKnowledgeContext,
  retrieveRelevantSnippets,
  STARTER_OPEN_RESOURCES,
  type KnowledgeDocument,
} from '@/lib/knowledge';
import {
  buildActionFingerprint,
  buildLocalFallbackPlan,
  cancelTaskPlan,
  DuplicateActionGuard,
  toZevaTaskState,
  transitionStepStatus,
  type TaskPlan,
} from '@/lib/task-planner';
import { useGeminiLive, type LiveActionEvent, type LiveSearchEvent } from '@/lib/use-gemini-live';
import {
  DEFAULT_ZEVA_CONFIG,
  extractCompanionSafePrefs,
  loadZevaConfig,
  loadZevaMemory,
  saveZevaConfig,
  saveZevaMemory,
  summarizeMemoryForPrompt,
  ZEVA_SPEC,
  type ZevaEmotion,
  type ZevaMemoryItem,
  type ZevaRobotConfig,
  type ZevaState,
} from '@/lib/zeva-spec';
import {
  detectConversationalEmotion,
  getComplexTaskAck,
  getEmotionLabel,
  getWakeAcknowledgment,
  getZevaGreeting,
  isControlPhrase,
  parseActivityCommand,
  type ZevaActivityId,
} from '@/lib/zeva-emotion';
import { splitIntoSpeechChunks } from '@/lib/tts-cache';
import {
  appendMessageToConversation,
  createConversation,
  deleteConversation,
  loadConversations,
  renameConversation,
  saveConversations,
  type ZevaConversation,
} from '@/lib/zeva-conversations';
import { useWakeWord } from '@/lib/use-wake-word';
import { ZevaRobot } from './zeva/ZevaRobot';
import { QUICK_ACTIVITY_BUTTONS, ZEVA_ACTIVITIES } from './zeva/ZevaActivityEngine';
import { ZevaVoiceVisualizer } from './zeva/ZevaVoiceVisualizer';
import { ZevaRobotOverlay } from './zeva/ZevaRobotOverlay';
import { useZevaEmotionController } from './zeva/ZevaEmotionController';
import { ZevaChatView } from './ZevaChatView';
import type { RestVoiceMetrics } from './VoiceDiagnosticsView';
import { VoiceOrb } from './VoiceOrb';
import { ApprovalModal } from './ApprovalModal';
import { DrawingPreview } from './DrawingPreview';
import { TaskTimeline } from './TaskTimeline';

const TabLoading = () => (
  <div className="rounded-2xl border border-white/10 bg-[#0a1126]/60 p-8 text-center text-sm text-[#7e94bb]">
    Loading panel...
  </div>
);

const ZevaSettingsView = dynamic(
  () => import('./ZevaSettingsView').then((m) => m.ZevaSettingsView),
  { ssr: false, loading: TabLoading }
);
const ZevaHelpView = dynamic(
  () => import('./ZevaHelpView').then((m) => m.ZevaHelpView),
  { ssr: false, loading: TabLoading }
);
const VoiceDiagnosticsView = dynamic(
  () => import('./VoiceDiagnosticsView').then((m) => m.VoiceDiagnosticsView),
  { ssr: false, loading: TabLoading }
);
const AIModelsView = dynamic(
  () => import('./AIModelsView').then((m) => m.AIModelsView),
  { ssr: false, loading: TabLoading }
);
const WorkflowsView = dynamic(
  () => import('./WorkflowsView').then((m) => m.WorkflowsView),
  { ssr: false, loading: TabLoading }
);
const HistoryView = dynamic(
  () => import('./HistoryView').then((m) => m.HistoryView),
  { ssr: false, loading: TabLoading }
);
const WindowsAppView = dynamic(
  () => import('./WindowsAppView').then((m) => m.WindowsAppView),
  { ssr: false, loading: TabLoading }
);
const DiagnosticsView = dynamic(
  () => import('./DiagnosticsView').then((m) => m.DiagnosticsView),
  { ssr: false, loading: TabLoading }
);
const ComputerUsePanel = dynamic(
  () => import('./ComputerUsePanel').then((m) => m.ComputerUsePanel),
  { ssr: false, loading: TabLoading }
);
const KnowledgeLibraryView = dynamic(
  () => import('./KnowledgeLibraryView').then((m) => m.KnowledgeLibraryView),
  { ssr: false, loading: TabLoading }
);
const DevicesView = dynamic(
  () => import('./DevicesView').then((m) => m.DevicesView),
  { ssr: false, loading: TabLoading }
);
const BrowserAssistPanel = dynamic(
  () => import('./ToolsPanels').then((m) => m.BrowserAssistPanel),
  { ssr: false, loading: TabLoading }
);
const DocumentStudioPanel = dynamic(
  () => import('./ToolsPanels').then((m) => m.DocumentStudioPanel),
  { ssr: false, loading: TabLoading }
);

type ViewTab =
  | 'home'
  | 'chat'
  | 'voice'
  | 'voice_diagnostics'
  | 'windows_control'
  | 'browser'
  | 'coding'
  | 'task_agent'
  | 'history'
  | 'devices'
  | 'ai_models'
  | 'tools'
  | 'knowledge'
  | 'permissions'
  | 'settings'
  | 'downloads'
  | 'help';

const HISTORY_STORAGE_KEY = 'my-ai-agent-task-history-v1';
const PREFS_STORAGE_KEY = 'my-ai-agent-prefs-v3';
const KNOWLEDGE_STORAGE_KEY = 'my-ai-agent-knowledge-v1';

function formatTimeNow(): string {
  return new Date().toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function actionToHistoryType(type: PendingDesktopAction['type']): ActionType {
  if (type === 'open_google_search') return 'web_search';
  if (type === 'paint_draw' || type === 'paint_draw_plan') return 'paint_draw';
  if (type === 'save_document') return 'create_document';
  if (type === 'open_downloads_video') return 'open_downloads_video';
  if (type === 'open_official_url') return 'browser_guide';
  if (type === 'read_screen') return 'read_screen';
  return 'open_app';
}

function actionToTargetLabel(action: PendingDesktopAction): string {
  if (action.type === 'open_google_search') return `Search: ${action.query || ''}`;
  if (action.type === 'paint_draw') return `Paint: ${(action.shape || 'house').replace('_', ' ')}`;
  if (action.type === 'paint_draw_plan') return `Paint Plan: ${action.customStrokes?.length || 0} strokes`;
  if (action.type === 'save_document') return `Save: ${action.filename || 'document'}`;
  if (action.type === 'open_downloads_video') {
    return action.videoName ? `Video: ${action.videoName}` : 'Downloads latest video';
  }
  if (action.type === 'open_official_url') return `Official: ${action.officialUrl || ''}`;
  if (action.type === 'read_screen') return 'Read visible screen';
  return `Open ${action.app || ''}`;
}

function mapVoiceLangToUi(lang: CompanionConfig['language']): LanguageCode {
  if (lang === 'gu-IN') return 'gu';
  if (lang === 'en-IN' || lang === 'en-US') return 'en';
  return 'hi';
}

export function AgentDashboard() {
  const [tab, setTab] = useState<ViewTab>('home');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);

  const [commandInput, setCommandInput] = useState('');
  const [userTranscript, setUserTranscript] = useState('');
  const [assistantTranscript, setAssistantTranscript] = useState('');
  const [lastPlan, setLastPlan] = useState<AgentPlanResponse | null>(null);
  const [activeTaskPlan, setActiveTaskPlan] = useState<TaskPlan | null>(null);
  const [liveSources, setLiveSources] = useState<SearchSource[]>([]);
  const [searchNote, setSearchNote] = useState('');
  const [statusNotice, setStatusNotice] = useState('');
  const [errorBanner, setErrorBanner] = useState('');
  const [quotaWarning, setQuotaWarning] = useState('');
  const [processingFallback, setProcessingFallback] = useState(false);
  const [previewingVoice, setPreviewingVoice] = useState(false);

  // ZEVA living companion state
  const [zevaConfig, setZevaConfig] = useState<ZevaRobotConfig>(DEFAULT_ZEVA_CONFIG);
  const [zevaMemory, setZevaMemory] = useState<ZevaMemoryItem[]>([]);
  const [isSleeping, setIsSleeping] = useState(false);
  const [detectedEmotion, setDetectedEmotion] = useState<ZevaEmotion>('neutral');
  const [transientState, setTransientState] = useState<ZevaState | null>(null);
  const [activeActivity, setActiveActivity] = useState<ZevaActivityId | null>(null);
  const activityTimerRef = useRef<number | null>(null);
  const [greetingSeed, setGreetingSeed] = useState(0);
  const [syncingPrefs, setSyncingPrefs] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');

  // Multi-conversation state
  const [conversations, setConversations] = useState<ZevaConversation[]>(() => [
    createConversation('Welcome Chat'),
  ]);
  const [activeConversationId, setActiveConversationId] = useState<string>('');

  const [history, setHistory] = useState<TaskHistoryItem[]>([]);
  const [knowledgeDocs, setKnowledgeDocs] = useState<KnowledgeDocument[]>(STARTER_OPEN_RESOURCES);
  const [pendingAction, setPendingAction] = useState<PendingDesktopAction | null>(null);
  const [sendingToCompanion, setSendingToCompanion] = useState(false);

  // Pairing token stays strictly in JS memory (never written to localStorage)
  const [config, setConfig] = useState<CompanionConfig>({
    baseUrl: 'http://127.0.0.1:8765',
    pairingToken: '',
    language: 'hi-IN',
    uiLanguage: 'en',
    theme: 'dark',
    floatingRobotEnabled: false,
    voiceName: 'Kore',
    voiceStyle: 'Friendly',
    answerLength: 'short',
    autoSpeakHindi: true,
    echoCancellation: true,
    noiseSuppression: true,
    echoGuard: true,
    micSensitivity: 0.045,
    silenceDurationMs: 650,
    connectionMode: 'local',
    selectedRemoteDeviceId: '',
    permissions: {
      allowPaintControl: true,
      allowDocumentSave: true,
      allowDownloadsVideo: true,
      allowBrowserAssist: true,
      allowScreenRead: true,
    },
    requireApproval: true,
  });

  const [connection, setConnection] = useState<CompanionConnectionResult | null>(null);
  const [testingConnection, setTestingConnection] = useState(false);
  const [geminiServerConfigured, setGeminiServerConfigured] = useState<boolean | null>(null);

  const [restMetrics, setRestMetrics] = useState<RestVoiceMetrics>({
    commandMs: null,
    ttsFirstAudioMs: null,
    ttsCached: false,
  });

  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const ttsCtxRef = useRef<AudioContext | null>(null);
  const pcmSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const pcmEndTimeRef = useRef<number>(0);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const ttsQueueTokenRef = useRef<number>(0);
  const ttsLevelRef = useRef<number>(0);
  const ttsRafRef = useRef<number | null>(null);
  const lastUserLineRef = useRef('');
  const dupGuardRef = useRef<DuplicateActionGuard>(new DuplicateActionGuard(2500));
  const transientTimerRef = useRef<number | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const t = UI_STRINGS[config.uiLanguage];

  const triggerTransientState = useCallback((st: ZevaState, ms = 2400) => {
    setTransientState(st);
    if (transientTimerRef.current) window.clearTimeout(transientTimerRef.current);
    transientTimerRef.current = window.setTimeout(() => {
      setTransientState(null);
    }, ms);
  }, []);

  // Load persisted state cleanly after mount (satisfies React Compiler ESLint rules)
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const savedZeva = loadZevaConfig();
        setZevaConfig(savedZeva);
        setZevaMemory(loadZevaMemory());
        setGreetingSeed(Math.floor(Math.random() * 10));

        const savedConvs = loadConversations();
        if (savedConvs.length > 0) {
          setConversations(savedConvs);
          setActiveConversationId(savedConvs[0].id);
        } else {
          const initial = createConversation('Welcome Chat');
          setConversations([initial]);
          setActiveConversationId(initial.id);
        }

        const savedHistory = localStorage.getItem(HISTORY_STORAGE_KEY);
        if (savedHistory) {
          const parsed = JSON.parse(savedHistory) as TaskHistoryItem[];
          if (Array.isArray(parsed)) setHistory(parsed.slice(0, 100));
        }

        const savedKnowledge = localStorage.getItem(KNOWLEDGE_STORAGE_KEY);
        if (savedKnowledge) {
          const parsedK = JSON.parse(savedKnowledge) as KnowledgeDocument[];
          if (Array.isArray(parsedK) && parsedK.length > 0) {
            setKnowledgeDocs(parsedK);
          }
        }

        const savedPrefs = localStorage.getItem(PREFS_STORAGE_KEY);
        if (savedPrefs) {
          const p = JSON.parse(savedPrefs) as Partial<CompanionConfig>;
          setConfig((prev) => ({
            ...prev,
            baseUrl: typeof p.baseUrl === 'string' ? p.baseUrl : prev.baseUrl,
            language:
              p.language === 'hi-IN' ||
              p.language === 'gu-IN' ||
              p.language === 'en-IN' ||
              p.language === 'en-US'
                ? p.language
                : prev.language,
            uiLanguage: p.uiLanguage === 'hi' ? 'hi' : 'en',
            theme: p.theme === 'light' ? 'light' : 'dark',
            floatingRobotEnabled:
              typeof p.floatingRobotEnabled === 'boolean'
                ? p.floatingRobotEnabled
                : prev.floatingRobotEnabled,
            voiceName: typeof p.voiceName === 'string' ? p.voiceName : prev.voiceName,
            voiceStyle:
              p.voiceStyle === 'Professional' || p.voiceStyle === 'Relaxed'
                ? p.voiceStyle
                : 'Friendly',
            answerLength: p.answerLength === 'detailed' ? 'detailed' : 'short',
            echoCancellation:
              typeof p.echoCancellation === 'boolean' ? p.echoCancellation : prev.echoCancellation,
            noiseSuppression:
              typeof p.noiseSuppression === 'boolean' ? p.noiseSuppression : prev.noiseSuppression,
            echoGuard: typeof p.echoGuard === 'boolean' ? p.echoGuard : prev.echoGuard,
            micSensitivity:
              typeof p.micSensitivity === 'number' &&
              p.micSensitivity >= 0.01 &&
              p.micSensitivity <= 0.25
                ? p.micSensitivity
                : prev.micSensitivity,
            silenceDurationMs:
              typeof p.silenceDurationMs === 'number' &&
              p.silenceDurationMs >= 450 &&
              p.silenceDurationMs <= 2500
                ? p.silenceDurationMs
                : prev.silenceDurationMs,
            connectionMode: p.connectionMode === 'remote' ? 'remote' : 'local',
            selectedRemoteDeviceId:
              typeof p.selectedRemoteDeviceId === 'string'
                ? p.selectedRemoteDeviceId
                : prev.selectedRemoteDeviceId,
            permissions: {
              allowPaintControl:
                typeof p.permissions?.allowPaintControl === 'boolean'
                  ? p.permissions.allowPaintControl
                  : prev.permissions.allowPaintControl,
              allowDocumentSave:
                typeof p.permissions?.allowDocumentSave === 'boolean'
                  ? p.permissions.allowDocumentSave
                  : prev.permissions.allowDocumentSave,
              allowDownloadsVideo:
                typeof p.permissions?.allowDownloadsVideo === 'boolean'
                  ? p.permissions.allowDownloadsVideo
                  : prev.permissions.allowDownloadsVideo,
              allowBrowserAssist:
                typeof p.permissions?.allowBrowserAssist === 'boolean'
                  ? p.permissions.allowBrowserAssist
                  : prev.permissions.allowBrowserAssist,
              allowScreenRead:
                typeof p.permissions?.allowScreenRead === 'boolean'
                  ? p.permissions.allowScreenRead
                  : prev.permissions.allowScreenRead,
            },
            requireApproval: true,
          }));
        }
      } catch {
        // Ignore storage errors
      }
    }, 0);

    fetch('/api/companion/meta')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { geminiServerConfigured?: boolean } | null) => {
        if (data && typeof data.geminiServerConfigured === 'boolean') {
          setGeminiServerConfigured(data.geminiServerConfigured);
        }
      })
      .catch(() => {});

    return () => {
      window.clearTimeout(timer);
      if (transientTimerRef.current) window.clearTimeout(transientTimerRef.current);
      if (ttsRafRef.current) window.cancelAnimationFrame(ttsRafRef.current);
      for (const s of pcmSourcesRef.current) {
        try {
          s.stop();
          s.disconnect();
        } catch {
          // already ended
        }
      }
      pcmSourcesRef.current = [];
      if (ttsCtxRef.current) {
        void ttsCtxRef.current.close().catch(() => {});
        ttsCtxRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = config.theme;
  }, [config.theme]);

  const updateZevaConfig = useCallback((patch: Partial<ZevaRobotConfig>) => {
    setZevaConfig((prev) => {
      const next = { ...prev, ...patch };
      saveZevaConfig(next);
      return next;
    });
  }, []);

  const updateConversationsState = useCallback((updater: (prev: ZevaConversation[]) => ZevaConversation[]) => {
    setConversations((prev) => {
      const next = updater(prev);
      saveConversations(next);
      return next;
    });
  }, []);

  const updateKnowledgeDocs = useCallback((next: KnowledgeDocument[]) => {
    setKnowledgeDocs(next);
    try {
      localStorage.setItem(KNOWLEDGE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota errors
    }
  }, []);

  const pushHistory = useCallback((entry: Omit<TaskHistoryItem, 'id' | 'timestamp'>) => {
    const newItem: TaskHistoryItem = {
      ...entry,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: formatTimeNow(),
    };
    setHistory((prev) => {
      const next = [newItem, ...prev].slice(0, 100);
      try {
        localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });
  }, []);

  const stagePendingAction = useCallback(
    (action: PendingDesktopAction, planKind: Parameters<typeof buildLocalFallbackPlan>[1]) => {
      const target = actionToTargetLabel(action);
      const fp = buildActionFingerprint(action.type, target, action.userText);
      if (!dupGuardRef.current.shouldAllow(fp)) return;
      setPendingAction(action);
      setActiveTaskPlan(buildLocalFallbackPlan(action.userText, planKind, target));
      if (action.type === 'paint_draw' || action.type === 'paint_draw_plan') {
        triggerTransientState('DRAWING', 4000);
      } else if (action.type === 'open_google_search') {
        triggerTransientState('SEARCHING', 3500);
      } else {
        triggerTransientState('WAITING', 3500);
      }
    },
    [triggerTransientState]
  );

  const handleLiveAction = useCallback(
    (ev: LiveActionEvent) => {
      if (ev.kind === 'paint_draw' && !config.permissions.allowPaintControl) {
        setErrorBanner('Paint control is turned off in Settings > Pairing & Privacy.');
        return;
      }
      if (ev.kind === 'open_downloads_video' && !config.permissions.allowDownloadsVideo) {
        setErrorBanner('Downloads video access is turned off in Settings > Pairing & Privacy.');
        return;
      }
      if (ev.kind === 'read_screen' && !config.permissions.allowScreenRead) {
        setErrorBanner('Screen reading is turned off in Settings > Pairing & Privacy.');
        return;
      }
      const userText = lastUserLineRef.current || ev.summary;
      const planKind =
        ev.kind === 'open_downloads_video'
          ? 'open_downloads_video'
          : ev.kind === 'paint_draw'
            ? 'paint_draw'
            : ev.kind === 'open_google_search'
              ? 'open_google_search'
              : 'open_app';

      stagePendingAction(
        {
          id: `${Date.now()}`,
          type: ev.kind,
          app: ev.app,
          shape: ev.shape,
          query: ev.query,
          videoName: ev.videoName,
          userText,
          planSummary: ev.summary,
          responseHi: ev.summary,
          responseEn: ev.summary,
          sources: ev.sources,
        },
        planKind
      );
    },
    [
      config.permissions.allowDownloadsVideo,
      config.permissions.allowPaintControl,
      config.permissions.allowScreenRead,
      stagePendingAction,
    ]
  );

  const handleLiveSearchResult = useCallback((ev: LiveSearchEvent) => {
    setLiveSources(ev.sources);
    setSearchNote(
      ev.unavailable
        ? `Automatic web research was unavailable for "${ev.query}". You can approve opening Google Search directly.`
        : `Web search verified ${ev.sources.length} source(s) for "${ev.query}".`
    );
  }, []);

  const handleLiveError = useCallback((message: string, code?: string) => {
    if (code === 'QUOTA_EXCEEDED') setQuotaWarning(message);
    else setErrorBanner(message);
    triggerTransientState('ERROR', 3200);
  }, [triggerTransientState]);

  const handleInputTranscript = useCallback((chunk: string) => {
    setUserTranscript((prev) => {
      const next = `${prev} ${chunk}`.trim().slice(-280);
      lastUserLineRef.current = next;
      const est = detectConversationalEmotion(next);
      setDetectedEmotion(est.emotion);
      return next;
    });
  }, []);

  const handleOutputTranscript = useCallback((chunk: string) => {
    setAssistantTranscript((prev) => `${prev} ${chunk}`.trim().slice(-900));
  }, []);

  const live = useGeminiLive({
    config,
    personality: zevaConfig.personalityMode,
    customInstructions: zevaConfig.customInstructions,
    bargeInEnabled: zevaConfig.bargeInEnabled,
    onInputTranscript: handleInputTranscript,
    onOutputTranscript: handleOutputTranscript,
    onActionRequest: handleLiveAction,
    onSearchResult: handleLiveSearchResult,
    onError: handleLiveError,
  });

  const updateConfig = useCallback(
    (next: CompanionConfig) => {
      setConfig(next);
      try {
        localStorage.setItem(
          PREFS_STORAGE_KEY,
          JSON.stringify({
            baseUrl: next.baseUrl,
            language: next.language,
            uiLanguage: next.uiLanguage,
            theme: next.theme,
            floatingRobotEnabled: next.floatingRobotEnabled,
            voiceName: next.voiceName,
            voiceStyle: next.voiceStyle,
            answerLength: next.answerLength,
            echoCancellation: next.echoCancellation,
            noiseSuppression: next.noiseSuppression,
            echoGuard: next.echoGuard,
            micSensitivity: next.micSensitivity,
            silenceDurationMs: next.silenceDurationMs,
            connectionMode: next.connectionMode,
            selectedRemoteDeviceId: next.selectedRemoteDeviceId,
            permissions: next.permissions,
          })
        );
      } catch {
        // Ignore
      }
      if (live.connected) {
        live.updateContext({
          voiceStyle: next.voiceStyle,
          answerLength: next.answerLength,
          language: next.language,
          personality: zevaConfig.personalityMode,
          customInstructions: zevaConfig.customInstructions,
        });
      }
    },
    [live, zevaConfig.personalityMode, zevaConfig.customInstructions]
  );

  const stopPreviewAudio = useCallback(() => {
    ttsQueueTokenRef.current += 1;
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    if (ttsRafRef.current) {
      window.cancelAnimationFrame(ttsRafRef.current);
      ttsRafRef.current = null;
    }
    ttsLevelRef.current = 0;
    for (const s of pcmSourcesRef.current) {
      try {
        s.stop();
        s.disconnect();
      } catch {
        // node may already be stopped
      }
    }
    pcmSourcesRef.current = [];
    pcmEndTimeRef.current = 0;
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
      previewAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setPreviewingVoice(false);
  }, []);

  const getOrCreateTtsContext = useCallback(() => {
    if (ttsCtxRef.current && ttsCtxRef.current.state !== 'closed') {
      return ttsCtxRef.current;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    const ctx = new AudioCtx();
    ttsCtxRef.current = ctx;
    return ctx;
  }, []);

  const playVoicePreview = useCallback(
    async (text?: string) => {
      stopPreviewAudio();
      const myToken = ttsQueueTokenRef.current;
      const ctrl = new AbortController();
      ttsAbortRef.current = ctrl;

      setPreviewingVoice(true);
      setErrorBanner('');
      const sample =
        text ||
        'नमस्ते! मैं ज़ेवा हूँ। आपकी चुनी हुई आवाज़ तैयार है — बताइए आज क्या करना है!';
      const trimmedSample = sample.trim();
      if (!trimmedSample) {
        setPreviewingVoice(false);
        return;
      }

      const playbackRate = Math.max(0.75, Math.min(1.35, zevaConfig.speechRate));
      const volume = Math.max(0, Math.min(1, zevaConfig.speechVolume));

      // Fast path: stream raw 24kHz mono Int16 LE PCM directly onto a persistent AudioContext
      const tryStreamPcm = async (): Promise<'played' | 'quota' | 'fallback'> => {
        const ctx = getOrCreateTtsContext();
        if (!ctx || typeof ReadableStream === 'undefined') return 'fallback';
        if (ctx.state === 'suspended') {
          await ctx.resume().catch(() => {});
        }
        const t0 = performance.now();
        const res = await fetch('/api/agent/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ctrl.signal,
          body: JSON.stringify({
            text: trimmedSample,
            language: config.language,
            voice: config.voiceName,
            style: config.voiceStyle,
            emotion: detectedEmotion,
            speechRate: zevaConfig.speechRate,
            stream: true,
          }),
        });
        if (myToken !== ttsQueueTokenRef.current) return 'played';
        if (res.status === 429) {
          const errData = (await res.json().catch(() => ({}))) as { error?: string };
          setQuotaWarning(errData.error || 'Gemini TTS quota reached.');
          return 'quota';
        }
        const ctype = (res.headers.get('content-type') || '').toLowerCase();
        const fmt = (res.headers.get('x-audio-format') || '').toLowerCase();
        if (!res.ok || !res.body || (!ctype.includes('octet-stream') && !fmt.includes('pcm'))) {
          return 'fallback';
        }

        const cachedHeader = res.headers.get('x-audio-cached') === 'true';
        const sampleRate = 24000;
        const gainNode = ctx.createGain();
        gainNode.gain.value = volume;
        gainNode.connect(ctx.destination);

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        gainNode.connect(analyser);
        const bins = new Uint8Array(analyser.frequencyBinCount);
        const pump = () => {
          if (myToken !== ttsQueueTokenRef.current) {
            ttsLevelRef.current = 0;
            return;
          }
          analyser.getByteFrequencyData(bins);
          let sum = 0;
          for (let i = 0; i < bins.length; i += 1) sum += bins[i];
          ttsLevelRef.current = Math.min(1, sum / bins.length / 90);
          ttsRafRef.current = window.requestAnimationFrame(pump);
        };
        ttsRafRef.current = window.requestAnimationFrame(pump);

        const reader = res.body.getReader();
        let carry: Uint8Array | null = null;
        let firstChunkScheduled = false;
        let scheduledCount = 0;
        pcmEndTimeRef.current = Math.max(ctx.currentTime + 0.02, pcmEndTimeRef.current);

        try {
          while (true) {
            const { value, done } = await reader.read();
            if (myToken !== ttsQueueTokenRef.current) {
              void reader.cancel().catch(() => {});
              return 'played';
            }
            if (done) break;
            if (!value || value.byteLength === 0) continue;

            let combined = value;
            if (carry && carry.byteLength > 0) {
              combined = new Uint8Array(carry.byteLength + value.byteLength);
              combined.set(carry, 0);
              combined.set(value, carry.byteLength);
              carry = null;
            }
            if (combined.byteLength % 2 === 1) {
              carry = combined.slice(combined.byteLength - 1);
              combined = combined.subarray(0, combined.byteLength - 1);
            }
            const sampleCount = combined.byteLength >> 1;
            if (sampleCount === 0) continue;

            const view = new DataView(
              combined.buffer,
              combined.byteOffset,
              combined.byteLength
            );
            const buffer = ctx.createBuffer(1, sampleCount, sampleRate);
            const out = buffer.getChannelData(0);
            for (let i = 0; i < sampleCount; i += 1) {
              out[i] = view.getInt16(i * 2, true) / 32768;
            }

            const src = ctx.createBufferSource();
            src.buffer = buffer;
            src.playbackRate.value = playbackRate;
            src.connect(gainNode);

            const startAt = Math.max(ctx.currentTime + 0.015, pcmEndTimeRef.current);
            src.start(startAt);
            pcmEndTimeRef.current = startAt + buffer.duration / playbackRate;
            pcmSourcesRef.current.push(src);
            scheduledCount += 1;

            if (!firstChunkScheduled) {
              firstChunkScheduled = true;
              setRestMetrics((prev) => ({
                ...prev,
                ttsFirstAudioMs: Math.round(performance.now() - t0),
                ttsCached: cachedHeader,
              }));
            }

            src.onended = () => {
              pcmSourcesRef.current = pcmSourcesRef.current.filter((n) => n !== src);
              try {
                src.disconnect();
              } catch {
                // ignore
              }
            };
          }
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return 'played';
          if (scheduledCount === 0) return 'fallback';
        }

        if (scheduledCount === 0) {
          if (ttsRafRef.current) {
            window.cancelAnimationFrame(ttsRafRef.current);
            ttsRafRef.current = null;
          }
          ttsLevelRef.current = 0;
          gainNode.disconnect();
          analyser.disconnect();
          return 'fallback';
        }

        // Wait cleanly for the final scheduled chunk to finish playing
        const remainingMs = Math.max(0, (pcmEndTimeRef.current - ctx.currentTime) * 1000) + 40;
        await new Promise<void>((resolve) => {
          const timer = window.setTimeout(resolve, remainingMs);
          ctrl.signal.addEventListener(
            'abort',
            () => {
              window.clearTimeout(timer);
              resolve();
            },
            { once: true }
          );
        });
        if (ttsRafRef.current) {
          window.cancelAnimationFrame(ttsRafRef.current);
          ttsRafRef.current = null;
        }
        ttsLevelRef.current = 0;
        gainNode.disconnect();
        analyser.disconnect();
        return 'played';
      };

      const fetchChunk = async (chunkText: string, recordFirstAudio: boolean) => {
        const t0 = performance.now();
        const res = await fetch('/api/agent/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ctrl.signal,
          body: JSON.stringify({
            text: chunkText,
            language: config.language,
            voice: config.voiceName,
            style: config.voiceStyle,
            emotion: detectedEmotion,
            speechRate: zevaConfig.speechRate,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          audioBase64?: string;
          mimeType?: string;
          cached?: boolean;
          error?: string;
        };
        if (recordFirstAudio && res.ok && data.audioBase64) {
          setRestMetrics((prev) => ({
            ...prev,
            ttsFirstAudioMs: Math.round(performance.now() - t0),
            ttsCached: Boolean(data.cached),
          }));
        }
        return { res, data };
      };

      const playAudioPayload = (audioBase64: string, mimeType?: string) =>
        new Promise<void>((resolve) => {
          if (myToken !== ttsQueueTokenRef.current) {
            resolve();
            return;
          }
          const audio = new Audio(`data:${mimeType || 'audio/wav'};base64,${audioBase64}`);
          audio.volume = volume;
          audio.playbackRate = playbackRate;
          previewAudioRef.current = audio;

          try {
            const ctx = getOrCreateTtsContext();
            if (ctx) {
              if (ctx.state === 'suspended') void ctx.resume().catch(() => {});
              const src = ctx.createMediaElementSource(audio);
              const analyser = ctx.createAnalyser();
              analyser.fftSize = 256;
              src.connect(analyser);
              analyser.connect(ctx.destination);
              const bins = new Uint8Array(analyser.frequencyBinCount);
              const pump = () => {
                if (audio.paused || audio.ended || myToken !== ttsQueueTokenRef.current) {
                  ttsLevelRef.current = 0;
                  try {
                    src.disconnect();
                    analyser.disconnect();
                  } catch {
                    // ignore
                  }
                  return;
                }
                analyser.getByteFrequencyData(bins);
                let sum = 0;
                for (let i = 0; i < bins.length; i += 1) sum += bins[i];
                ttsLevelRef.current = Math.min(1, sum / bins.length / 90);
                ttsRafRef.current = window.requestAnimationFrame(pump);
              };
              audio.onplay = () => {
                ttsRafRef.current = window.requestAnimationFrame(pump);
              };
            }
          } catch {
            // AudioContext fallback keeps mouth calm instead of fake random motion
          }

          audio.onended = () => {
            ttsLevelRef.current = 0;
            resolve();
          };
          audio.onerror = () => {
            ttsLevelRef.current = 0;
            resolve();
          };
          void audio.play().catch(() => resolve());
        });

      try {
        const streamOutcome = await tryStreamPcm();
        if (myToken !== ttsQueueTokenRef.current) return;
        if (streamOutcome === 'quota') {
          setPreviewingVoice(false);
          return;
        }
        if (streamOutcome === 'played') {
          setPreviewingVoice(false);
          return;
        }

        // Unary WAV fallback with smaller first chunk for quicker time-to-first-audio
        const chunks = splitIntoSpeechChunks(trimmedSample, 65);
        if (chunks.length === 0) {
          setPreviewingVoice(false);
          return;
        }
        let nextPromise = fetchChunk(chunks[0], true);
        for (let i = 0; i < chunks.length; i += 1) {
          if (myToken !== ttsQueueTokenRef.current) return;
          const { res, data } = await nextPromise;
          if (myToken !== ttsQueueTokenRef.current) return;
          if (res.status === 429) {
            setQuotaWarning(data.error || 'Gemini TTS quota reached.');
            setPreviewingVoice(false);
            return;
          }
          if (!res.ok || !data.audioBase64) {
            setErrorBanner(data.error || 'Voice preview unavailable right now.');
            setPreviewingVoice(false);
            return;
          }
          if (i + 1 < chunks.length) {
            nextPromise = fetchChunk(chunks[i + 1], false);
          }
          await playAudioPayload(data.audioBase64, data.mimeType);
        }
        if (myToken === ttsQueueTokenRef.current) {
          setPreviewingVoice(false);
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        if (myToken === ttsQueueTokenRef.current) {
          setErrorBanner('Could not play voice preview.');
          setPreviewingVoice(false);
        }
      }
    },
    [
      config.language,
      config.voiceName,
      config.voiceStyle,
      detectedEmotion,
      zevaConfig.speechRate,
      zevaConfig.speechVolume,
      stopPreviewAudio,
      getOrCreateTtsContext,
    ]
  );

  const triggerActivity = useCallback(
    (id: ZevaActivityId, speak = false) => {
      const spec = ZEVA_ACTIVITIES[id];
      if (!spec) return;
      if (activityTimerRef.current) {
        window.clearTimeout(activityTimerRef.current);
        activityTimerRef.current = null;
      }
      if (id === 'sleep') {
        setIsSleeping(true);
        setActiveActivity(null);
      } else {
        setIsSleeping(false);
        setActiveActivity(id);
        triggerTransientState(spec.state, Math.max(1200, spec.durationMs));
        if (spec.durationMs > 0) {
          activityTimerRef.current = window.setTimeout(() => {
            setActiveActivity(null);
          }, spec.durationMs);
        }
      }
      setStatusNotice(spec.replyHi);
      if (speak && config.autoSpeakHindi && !live.muted) {
        void playVoicePreview(spec.replyHi);
      }
    },
    [config.autoSpeakHindi, live.muted, playVoicePreview, triggerTransientState]
  );

  // Unified amplitude ref feeding both ZevaMouth & ZevaVoiceVisualizer
  const activeAudioLevelRef = useRef<number>(0);
  useEffect(() => {
    let raf = 0;
    const sync = () => {
      const liveLevel = live.state === 'speaking' ? live.outputLevelRef.current : live.audioLevelRef.current;
      activeAudioLevelRef.current = previewingVoice ? ttsLevelRef.current : liveLevel;
      raf = window.requestAnimationFrame(sync);
    };
    raf = window.requestAnimationFrame(sync);
    return () => window.cancelAnimationFrame(raf);
  }, [live.audioLevelRef, live.outputLevelRef, live.state, previewingVoice]);

  const submitCommand = useCallback(
    async (
      rawText: string,
      source: 'text' | 'quick',
      attachedImage?: { base64: string; mimeType: string; preview: string }
    ) => {
      const text = rawText.trim();
      if (!text && !attachedImage) return;

      const control = isControlPhrase(text);
      if (control === 'stop' || control === 'cancel') {
        stopPreviewAudio();
        abortControllerRef.current?.abort();
        live.stopSession('stopped');
        setPendingAction(null);
        setActiveTaskPlan((prev) => (prev ? cancelTaskPlan(prev, 'Stopped by user.') : prev));
        setStatusNotice('Stopped immediately.');
        triggerTransientState('WAITING', 1800);
        return;
      }
      if (control === 'sleep') {
        stopPreviewAudio();
        setIsSleeping(true);
        setStatusNotice('ZEVA is sleeping. Say "Hey ZEVA" or click Wake.');
        return;
      }
      if (control === 'wake' || control === 'continue' || control === 'resume') {
        setIsSleeping(false);
        triggerTransientState('WAKE_UP', 1800);
        if (live.paused) live.togglePause();
        return;
      }
      if (control === 'wait') {
        stopPreviewAudio();
        if (live.connected && !live.paused) live.togglePause();
        setStatusNotice('Paused — waiting for you to say resume or continue.');
        return;
      }

      if (isSleeping) setIsSleeping(false);

      // Instant 0ms robot activity/trick trigger (no unnecessary network round-trip)
      const activityMatch = !attachedImage ? parseActivityCommand(text) : null;
      if (activityMatch) {
        setUserTranscript(text);
        setAssistantTranscript(ZEVA_ACTIVITIES[activityMatch].replyHi);
        triggerActivity(activityMatch, true);
        return;
      }

      const est = detectConversationalEmotion(text);
      setDetectedEmotion(est.emotion);

      setErrorBanner('');
      setStatusNotice('');
      setSearchNote('');
      setUserTranscript(text);
      setAssistantTranscript('');
      lastUserLineRef.current = text;

      const convId = activeConversationId || conversations[0]?.id;
      if (convId) {
        updateConversationsState((prev) =>
          appendMessageToConversation(prev, convId, {
            id: `u_${Date.now()}`,
            role: 'user',
            text,
            timestamp: Date.now(),
            emotion: est.emotion,
            imagePreview: attachedImage?.preview,
          })
        );
      }

      // If image attached, route to /api/agent/vision directly
      if (attachedImage) {
        setProcessingFallback(true);
        triggerTransientState('SEARCHING', 3000);
        try {
          const vRes = await fetch('/api/agent/vision', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              imageBase64: attachedImage.base64,
              mimeType: attachedImage.mimeType,
              question: text,
              language: config.language,
            }),
          });
          const vData = (await vRes.json().catch(() => ({}))) as { reply?: string; error?: string };
          if (vRes.ok && vData.reply) {
            setAssistantTranscript(vData.reply);
            triggerTransientState('HAPPY', 2600);
            if (convId) {
              updateConversationsState((prev) =>
                appendMessageToConversation(prev, convId, {
                  id: `a_${Date.now()}`,
                  role: 'assistant',
                  text: vData.reply || '',
                  timestamp: Date.now(),
                })
              );
            }
            if (config.autoSpeakHindi) void playVoicePreview(vData.reply);
          } else {
            setErrorBanner(vData.error || 'Could not analyze attached image.');
            triggerTransientState('ERROR', 2600);
          }
        } catch {
          setErrorBanner('Network error analyzing attached image.');
        } finally {
          setProcessingFallback(false);
        }
        return;
      }

      const fp = buildActionFingerprint('command', source, text);
      if (!dupGuardRef.current.shouldAllow(fp)) {
        setStatusNotice('Ignored duplicate command sent within 2.5 seconds.');
        return;
      }

      // Stream into live session if active
      if (live.connected && live.sendText(text)) {
        pushHistory({
          source,
          language: config.language,
          userText: text,
          actionType: 'answer_question',
          targetLabel: 'Gemini Live Stream',
          responseHi: 'Sent to live voice session for instant spoken reply.',
          responseEn: 'Sent to live voice session.',
          status: 'completed',
          detail: `Model: ${live.activeModel} · Voice: ${config.voiceName}`,
        });
        return;
      }

      const snippets = retrieveRelevantSnippets(knowledgeDocs, text, 3);
      const knowledgeContext = formatKnowledgeContext(snippets);
      const knowledgeTitles = Array.from(new Set(snippets.map((s) => s.docTitle)));
      const activeConv = conversations.find((c) => c.id === convId);
      const recentHistory = (activeConv?.messages || []).slice(-6).map((m) => ({
        role: m.role,
        text: m.text,
      }));
      const memorySummary = summarizeMemoryForPrompt(zevaMemory, zevaConfig.memoryEnabled);

      abortControllerRef.current?.abort();
      const ctrl = new AbortController();
      abortControllerRef.current = ctrl;

      setProcessingFallback(true);
      // Immediate natural acknowledgment for complex/longer requests while backend processes
      const isComplexRequest =
        text.length >= 65 ||
        /\b(draw|paint|banao|search|dhundo|screen|dekho|explain|samjhao|document|report|write)\b/i.test(text);
      if (isComplexRequest) {
        const ackLang =
          config.language === 'gu-IN'
            ? 'gu'
            : config.language === 'en-IN' || config.language === 'en-US'
            ? 'en'
            : 'hi';
        setStatusNotice(getComplexTaskAck(ackLang));
      }
      const t0 = Date.now();
      try {
        const res = await fetch('/api/agent/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ctrl.signal,
          body: JSON.stringify({
            text,
            language: config.language,
            answerLength: config.answerLength,
            knowledgeContext,
            knowledgeTitles,
            personalityMode: zevaConfig.personalityMode,
            customInstructions: zevaConfig.customInstructions,
            memorySummary,
            conversationHistory: recentHistory,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as AgentPlanResponse & {
          error?: string;
          suggested_zeva_state?: ZevaState;
        };
        const latencyMs = Date.now() - t0;
        setRestMetrics((prev) => ({ ...prev, commandMs: latencyMs }));

        if (!res.ok) {
          if (res.status === 429) setQuotaWarning(data.error || 'Quota limit reached.');
          else setErrorBanner(data.error || `Command failed (HTTP ${res.status}).`);
          triggerTransientState('ERROR', 2800);
          return;
        }

        setLastPlan(data);
        setAssistantTranscript(data.response_hi);
        setLiveSources(data.sources || []);
        if (data.suggested_zeva_state) {
          triggerTransientState(data.suggested_zeva_state, 2800);
        }

        if (convId) {
          updateConversationsState((prev) =>
            appendMessageToConversation(prev, convId, {
              id: `a_${Date.now()}`,
              role: 'assistant',
              text: data.response_hi,
              timestamp: Date.now(),
              zevaState: data.suggested_zeva_state,
            })
          );
        }

        if (data.search_unavailable_reason) setSearchNote(data.search_unavailable_reason);
        else if (data.knowledge_used && data.knowledge_used.length > 0) {
          setSearchNote(`Used Knowledge Library source(s): ${data.knowledge_used.join(', ')}`);
        }

        if (config.autoSpeakHindi) {
          void playVoicePreview(data.response_hi);
        }

        if (data.action_type === 'open_app' && data.target_app) {
          stagePendingAction(
            {
              id: `${Date.now()}`,
              type: 'open_app',
              app: data.target_app,
              userText: text,
              planSummary: data.plan_summary,
              responseHi: data.response_hi,
              responseEn: data.response_en,
            },
            'open_app'
          );
        } else if (data.action_type === 'paint_draw' && data.draw_shape) {
          if (!config.permissions.allowPaintControl) {
            setErrorBanner('Paint control is turned off in Settings > Pairing & Privacy.');
            return;
          }
          stagePendingAction(
            {
              id: `${Date.now()}`,
              type: data.custom_strokes?.length ? 'paint_draw_plan' : 'paint_draw',
              app: 'paint',
              shape: data.draw_shape,
              customStrokes: data.custom_strokes,
              userText: text,
              planSummary: data.plan_summary,
              responseHi: data.response_hi,
              responseEn: data.response_en,
            },
            'paint_draw'
          );
        } else if (data.action_type === 'open_downloads_video') {
          if (!config.permissions.allowDownloadsVideo) {
            setErrorBanner('Downloads video access is turned off in Settings > Pairing & Privacy.');
            return;
          }
          stagePendingAction(
            {
              id: `${Date.now()}`,
              type: 'open_downloads_video',
              videoName: data.search_query || '',
              userText: text,
              planSummary: data.plan_summary,
              responseHi: data.response_hi,
              responseEn: data.response_en,
            },
            'open_downloads_video'
          );
        } else if (data.action_type === 'browser_guide' && data.official_url) {
          if (!config.permissions.allowBrowserAssist) {
            setErrorBanner('Browser assistance is turned off in Settings > Pairing & Privacy.');
            return;
          }
          stagePendingAction(
            {
              id: `${Date.now()}`,
              type: 'open_official_url',
              officialUrl: data.official_url,
              userText: text,
              planSummary: data.plan_summary,
              responseHi: data.response_hi,
              responseEn: data.response_en,
            },
            'browser_guide'
          );
        } else if (data.action_type === 'read_screen') {
          if (!config.permissions.allowScreenRead) {
            setErrorBanner('Screen reading is turned off in Settings > Pairing & Privacy.');
            return;
          }
          stagePendingAction(
            {
              id: `${Date.now()}`,
              type: 'read_screen',
              userText: text,
              planSummary: data.plan_summary || 'Capture one screenshot to inspect your visible screen.',
              responseHi: data.response_hi,
              responseEn: data.response_en,
            },
            'open_app'
          );
        } else if (data.action_type === 'web_search') {
          stagePendingAction(
            {
              id: `${Date.now()}`,
              type: 'open_google_search',
              query: data.search_query || text,
              userText: text,
              planSummary: data.plan_summary,
              responseHi: data.response_hi,
              responseEn: data.response_en,
              sources: data.sources,
            },
            'open_google_search'
          );
        } else {
          pushHistory({
            source,
            language: config.language,
            userText: text,
            actionType: data.action_type,
            targetLabel:
              data.action_type === 'unsupported'
                ? 'Blocked'
                : data.action_type === 'create_document'
                  ? 'Document Studio'
                  : 'Answer',
            responseHi: data.response_hi,
            responseEn: data.response_en,
            status: data.action_type === 'unsupported' ? 'blocked' : 'completed',
            detail:
              data.action_type === 'unsupported'
                ? 'Blocked by safety allowlist'
                : knowledgeTitles.length > 0
                  ? `Answered with Knowledge Library (${knowledgeTitles.join(', ')})`
                  : `Answered via Gemini (${zevaConfig.personalityMode})`,
            sources: data.sources,
            latencyMs,
          });
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError') return;
        setErrorBanner(err instanceof Error ? err.message : 'Network error calling backend.');
        triggerTransientState('ERROR', 2600);
      } finally {
        setProcessingFallback(false);
      }
    },
    [
      activeConversationId,
      config.answerLength,
      config.autoSpeakHindi,
      config.language,
      config.permissions.allowBrowserAssist,
      config.permissions.allowDownloadsVideo,
      config.permissions.allowPaintControl,
      config.permissions.allowScreenRead,
      config.voiceName,
      conversations,
      isSleeping,
      knowledgeDocs,
      live,
      playVoicePreview,
      pushHistory,
      stagePendingAction,
      stopPreviewAudio,
      triggerActivity,
      triggerTransientState,
      updateConversationsState,
      zevaConfig.customInstructions,
      zevaConfig.memoryEnabled,
      zevaConfig.personalityMode,
      zevaMemory,
    ]
  );

  // Honest browser wake-word listener (Chrome/Edge visible tab)
  const wake = useWakeWord({
    wakeMode: isSleeping ? 'wake_word' : zevaConfig.wakeMode,
    language: mapVoiceLangToUi(config.language),
    activationSound: zevaConfig.activationSound,
    isAssistantSpeaking: previewingVoice || live.state === 'speaking',
    onWakeDetected: (_phrase, remainder) => {
      setIsSleeping(false);
      triggerTransientState('WAKE_UP', 2000);
      if (!remainder) {
        const ack = getWakeAcknowledgment(mapVoiceLangToUi(config.language));
        setStatusNotice(ack);
        if (config.autoSpeakHindi) void playVoicePreview(ack);
      }
    },
    onCommandTranscript: (text) => {
      void submitCommand(text, 'text');
    },
    onControlPhrase: (control) => {
      if (control === 'stop' || control === 'cancel') {
        stopPreviewAudio();
        live.interruptPlayback();
        setPendingAction(null);
        setStatusNotice('Voice command: Stopped.');
      } else if (control === 'wait') {
        stopPreviewAudio();
        if (live.connected && !live.paused) live.togglePause();
        setStatusNotice('Paused — waiting for your signal.');
      } else if (control === 'sleep') {
        setIsSleeping(true);
        setStatusNotice('ZEVA is sleeping.');
      } else if (control === 'wake' || control === 'resume' || control === 'continue') {
        setIsSleeping(false);
        if (live.paused) live.togglePause();
        triggerTransientState('WAKE_UP', 1800);
      }
    },
  });

  const handleStartAgent = () => {
    setIsSleeping(false);
    setErrorBanner('');
    setQuotaWarning('');
    setStatusNotice('Starting persistent Gemini Live voice session...');
    setUserTranscript('');
    setAssistantTranscript('');
    setLiveSources([]);
    setSearchNote('');
    triggerTransientState('WAKE_UP', 1400);
    live.startSession();
  };

  const handleStopAgent = () => {
    stopPreviewAudio();
    wake.stopStandby();
    live.stopSession('offline');
    setStatusNotice('Voice session stopped.');
  };

  const handleEmergencyStop = async () => {
    stopPreviewAudio();
    abortControllerRef.current?.abort();
    wake.stopStandby();
    live.stopSession('stopped');
    setPendingAction(null);
    setActiveTaskPlan((prev) => (prev ? cancelTaskPlan(prev, 'Emergency Stop activated.') : prev));
    const res = await sendCompanionEmergencyStop(config.baseUrl, config.pairingToken);
    setStatusNotice(`Emergency Stop active. ${res.message}`);
    triggerTransientState('ERROR', 1800);
  };

  const handleTestConnection = async () => {
    setTestingConnection(true);
    const result = await testCompanionConnection(config.baseUrl, config.pairingToken);
    setConnection(result);
    setTestingConnection(false);
    if (result.authenticated) triggerTransientState('SUCCESS', 2000);
  };

  const handleSyncPrefsToWindows = async () => {
    setSyncingPrefs(true);
    setSyncMessage('');
    const res = await syncZevaPrefsToCompanion(
      config.baseUrl,
      config.pairingToken,
      extractCompanionSafePrefs(zevaConfig)
    );
    setSyncMessage(res.message);
    setSyncingPrefs(false);
  };

  const handleUnpairLocal = async () => {
    const res = await unpairCompanion(config.baseUrl, config.pairingToken);
    setConfig((prev) => ({ ...prev, pairingToken: '' }));
    setConnection(null);
    setStatusNotice(res.message);
  };

  const handleCancelActivePlan = () => {
    setPendingAction(null);
    setActiveTaskPlan((prev) => (prev ? cancelTaskPlan(prev, 'Cancelled by user.') : null));
    setStatusNotice('Task plan cancelled.');
  };

  const handleApprovePending = async () => {
    if (!pendingAction) return;
    const action = pendingAction;
    const localReady = Boolean(connection?.authenticated);
    const remoteReady =
      config.connectionMode === 'remote' && Boolean(config.selectedRemoteDeviceId);

    setActiveTaskPlan((prev) => {
      if (!prev || prev.steps.length < 4) return prev;
      let next = transitionStepStatus(prev, prev.steps[1].id, 'completed', 'User approved action.');
      next = transitionStepStatus(next, next.steps[2].id, 'running', 'Sending to target...');
      return next;
    });

    if (action.type === 'open_google_search' && !localReady && !remoteReady) {
      setActiveTaskPlan((prev) => {
        if (!prev || prev.steps.length < 4) return prev;
        let next = transitionStepStatus(prev, prev.steps[2].id, 'completed', 'Opened in browser.');
        next = transitionStepStatus(next, next.steps[3].id, 'completed', 'Google Search tab requested.');
        return { ...next, finalSummary: 'Opened Google Search directly in your browser.' };
      });
      pushHistory({
        source: 'text',
        language: config.language,
        userText: action.userText,
        actionType: 'web_search',
        targetLabel: actionToTargetLabel(action),
        responseHi: action.responseHi,
        responseEn: action.responseEn,
        status: 'completed',
        detail: 'Opened Google Search directly in browser (companion offline).',
        sources: action.sources,
      });
      setPendingAction(null);
      triggerTransientState('SUCCESS', 2000);
      return;
    }

    if (action.type === 'open_official_url' && action.officialUrl && !localReady && !remoteReady) {
      setActiveTaskPlan((prev) => {
        if (!prev || prev.steps.length < 4) return prev;
        let next = transitionStepStatus(prev, prev.steps[2].id, 'completed', 'Opened official page.');
        next = transitionStepStatus(
          next,
          next.steps[3].id,
          'completed',
          'Complete verification, CAPTCHA, and consent personally.'
        );
        return { ...next, finalSummary: `Opened ${action.officialUrl}` };
      });
      pushHistory({
        source: 'text',
        language: config.language,
        userText: action.userText,
        actionType: 'browser_guide',
        targetLabel: actionToTargetLabel(action),
        responseHi: action.responseHi,
        responseEn: action.responseEn,
        status: 'completed',
        detail: 'Opened official HTTPS page in browser.',
      });
      setPendingAction(null);
      triggerTransientState('SUCCESS', 2000);
      return;
    }

    const payload: CompanionActionPayload =
      action.type === 'open_app' && action.app
        ? { type: 'open_app', app: action.app, user_text: action.userText }
        : action.type === 'paint_draw_plan' && action.customStrokes
          ? {
              type: 'paint_draw_plan',
              title: action.planSummary.slice(0, 60) || 'Custom Drawing',
              strokes: action.customStrokes,
              user_text: action.userText,
            }
          : action.type === 'paint_draw' && action.shape
            ? { type: 'paint_draw', shape: action.shape, user_text: action.userText }
            : action.type === 'save_document' && action.filename && typeof action.content === 'string'
              ? {
                  type: 'save_document',
                  filename: action.filename,
                  content: action.content,
                  open_editor: true,
                  user_text: action.userText,
                }
              : action.type === 'open_downloads_video'
                ? {
                    type: 'open_downloads_video',
                    video_name: action.videoName || '',
                    user_text: action.userText,
                  }
                : action.type === 'open_official_url' && action.officialUrl
                  ? { type: 'open_official_url', url: action.officialUrl, user_text: action.userText }
                  : action.type === 'read_screen'
                    ? { type: 'read_screen', user_text: action.userText }
                    : {
                        type: 'open_google_search',
                        query: action.query || action.userText,
                        user_text: action.userText,
                      };

    setSendingToCompanion(true);
    let ok = false;
    let message = '';
    let verifiedWindow = '';

    if (remoteReady) {
      try {
        const res = await fetch('/api/remote/tasks', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            deviceId: config.selectedRemoteDeviceId,
            actionType: payload.type,
            payload,
            userText: action.userText,
          }),
        });
        const data = (await res.json().catch(() => ({}))) as { task?: { id: string }; error?: string };
        if (res.ok && data.task) {
          ok = true;
          message = `Queued for remote PC (${data.task.id}). Your Windows app will ask permission before running it.`;
        } else {
          message = data.error || `Remote relay rejected task (HTTP ${res.status}).`;
        }
      } catch {
        message = 'Network error queuing remote task.';
      }
    } else {
      const result = await sendCompanionAction(config.baseUrl, config.pairingToken, payload);
      ok = result.ok;
      message = result.message;
      verifiedWindow = result.verifiedWindow || '';

      if (ok && action.type === 'read_screen' && result.screenshotBase64) {
        try {
          const vRes = await fetch('/api/agent/vision', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              imageBase64: result.screenshotBase64,
              mimeType: result.screenshotMime || 'image/jpeg',
              question: action.userText,
              language: config.language,
            }),
          });
          const vData = (await vRes.json().catch(() => ({}))) as { reply?: string; error?: string };
          if (vRes.ok && vData.reply) {
            setAssistantTranscript(vData.reply);
            message = 'Approved screenshot analyzed.';
            if (config.autoSpeakHindi) void playVoicePreview(vData.reply);
          } else if (vData.error) {
            message = `${message} (Vision note: ${vData.error})`;
          }
        } catch {
          message = `${message} (Could not analyze screenshot right now.)`;
        }
      }
    }

    setSendingToCompanion(false);
    setPendingAction(null);
    triggerTransientState(ok ? 'SUCCESS' : 'ERROR', 2500);

    const status: TaskStatus = ok ? 'completed' : 'error';
    if (ok) setStatusNotice(message);
    else setErrorBanner(message);

    setActiveTaskPlan((prev) => {
      if (!prev || prev.steps.length < 4) return prev;
      if (ok && !remoteReady) {
        let next = transitionStepStatus(prev, prev.steps[2].id, 'completed', message);
        next = transitionStepStatus(
          next,
          next.steps[3].id,
          'completed',
          verifiedWindow ? `Active window: ${verifiedWindow}` : 'Companion confirmed success.'
        );
        return { ...next, finalSummary: message };
      }
      if (ok && remoteReady) {
        let next = transitionStepStatus(prev, prev.steps[2].id, 'running', message);
        next = transitionStepStatus(
          next,
          next.steps[3].id,
          'pending',
          'Waiting for remote PC confirmation in Devices tab.'
        );
        return { ...next, finalSummary: message };
      }
      return {
        ...transitionStepStatus(prev, prev.steps[2].id, 'failed', message),
        finalSummary: message,
      };
    });

    pushHistory({
      source: 'text',
      language: config.language,
      userText: action.userText,
      actionType: actionToHistoryType(action.type),
      targetLabel: actionToTargetLabel(action),
      responseHi: action.responseHi,
      responseEn: action.responseEn,
      status,
      detail: verifiedWindow ? `${message} (Window: ${verifiedWindow})` : message,
      sources: action.sources,
    });
  };

  const handleDenyPending = () => {
    if (!pendingAction) return;
    pushHistory({
      source: 'text',
      language: config.language,
      userText: pendingAction.userText,
      actionType: actionToHistoryType(pendingAction.type),
      targetLabel: actionToTargetLabel(pendingAction),
      responseHi: pendingAction.responseHi,
      responseEn: pendingAction.responseEn,
      status: 'denied',
      detail: 'Cancelled by user before sending to Windows.',
      sources: pendingAction.sources,
    });
    setActiveTaskPlan((prev) => (prev ? cancelTaskPlan(prev, 'Denied by user before execution.') : null));
    setPendingAction(null);
    setStatusNotice('Action cancelled. Nothing was sent to Windows.');
  };

  const companionConnected =
    Boolean(connection?.authenticated) ||
    (config.connectionMode === 'remote' && Boolean(config.selectedRemoteDeviceId));

  const orbState = processingFallback ? 'thinking' : sendingToCompanion ? 'working' : live.state;

  const zevaController = useZevaEmotionController({
    agentState: orbState,
    voiceState: wake.voiceState,
    isSleeping,
    isSpeaking: previewingVoice || live.state === 'speaking',
    detectedEmotion,
    overrideState: null,
    transientState,
    config: zevaConfig,
  });

  const activeConv = conversations.find((c) => c.id === activeConversationId) || conversations[0];
  const greetingText = useMemo(
    () => getZevaGreeting(mapVoiceLangToUi(config.language), zevaConfig.personalityMode, greetingSeed),
    [config.language, zevaConfig.personalityMode, greetingSeed]
  );

  const taskCanonicalState = toZevaTaskState(activeTaskPlan, live.paused);

  const sidebarItems: Array<{
    key: ViewTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: 'home', label: 'Home', icon: Home },
    { key: 'chat', label: 'Chat Assistant', icon: MessageSquare },
    { key: 'voice', label: 'Voice Assistant', icon: Mic },
    { key: 'voice_diagnostics', label: 'Voice Diagnostics', icon: Gauge },
    { key: 'windows_control', label: 'Computer Control', icon: Monitor },
    { key: 'browser', label: 'Browser Agent', icon: Globe },
    { key: 'coding', label: 'Coding Agent', icon: Code2 },
    { key: 'tools', label: 'Documents', icon: Puzzle },
    { key: 'task_agent', label: 'Tasks', icon: Activity },
    { key: 'history', label: 'History', icon: History },
    { key: 'devices', label: 'Connected Devices', icon: Laptop },
    { key: 'ai_models', label: 'AI Models', icon: Cpu },
    { key: 'knowledge', label: 'Knowledge', icon: BookOpen },
    { key: 'settings', label: 'Robot Settings', icon: Settings },
    { key: 'permissions', label: 'Permissions', icon: ShieldCheck },
    { key: 'downloads', label: 'Downloads', icon: Download },
    { key: 'help', label: 'Help', icon: HelpCircle },
  ];

  const homeQuickActions: Array<{
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    command?: string;
    kind?: 'tools' | 'voice';
  }> = [
    { label: 'Open Paint', icon: Palette, command: 'Paint kholo' },
    { label: 'Open Chrome', icon: Compass, command: 'Chrome kholo' },
    { label: 'Open Notepad', icon: FileText, command: 'Notepad kholo' },
    { label: 'Calculator', icon: Calculator, command: 'Calculator kholo' },
    { label: 'Create Doc', icon: AppWindow, kind: 'tools' },
    { label: 'Search Web', icon: Search, command: 'Google par search karo latest AI news in India' },
    { label: 'Analyze Screen', icon: Monitor, command: 'Meri screen dekho aur batao kya dikh raha hai' },
    { label: 'Start Voice', icon: Mic, kind: 'voice' },
  ];

  const recentAlerts = [errorBanner, quotaWarning, wake.lastError].filter(Boolean);

  return (
    <div className="min-h-screen flex bg-[#040712] text-[#F1F5FF]">
      {/* Left Desktop Sidebar */}
      <aside className="hidden lg:flex w-60 shrink-0 flex-col border-r border-white/10 bg-[#060A18]/92 sticky top-0 h-screen">
        <div className="h-16 px-5 flex items-center gap-2.5 border-b border-white/10">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-cyan-400 via-blue-500 to-purple-500 flex items-center justify-center shadow-lg shadow-cyan-500/20">
            <Bot className="w-4 h-4 text-white" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold tracking-tight text-white truncate">ZEVA AI</div>
            <div className="text-[10px] text-cyan-300/80 truncate">Living Companion</div>
          </div>
        </div>

        <nav aria-label="Workspace navigation" className="flex-1 overflow-y-auto p-3 space-y-0.5">
          {sidebarItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`w-full flex items-center gap-3 px-3 py-2 rounded-xl text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-cyan-500/20 to-blue-600/20 text-white border border-cyan-400/35'
                    : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-cyan-300' : ''}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-white/10 text-[11px] text-slate-400 space-y-1">
          <div className="flex items-center justify-between">
            <span>Windows PC</span>
            <span className={companionConnected ? 'text-emerald-300' : 'text-amber-300'}>
              {companionConnected ? 'Connected' : 'Offline'}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Voice Engine</span>
            <span className={live.connected ? 'text-cyan-300' : 'text-slate-500'}>
              {live.connected ? 'Live' : 'Standby'}
            </span>
          </div>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Single-Line Top Bar */}
        <header className="sticky top-0 z-30 h-16 px-4 sm:px-6 border-b border-white/10 bg-[#050916]/88 backdrop-blur-xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              aria-label="Toggle menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <div className="lg:hidden font-semibold text-sm text-white whitespace-nowrap">
              ZEVA AI
            </div>
            <div className="hidden sm:flex items-center gap-2 text-xs text-slate-300 truncate">
              <span className="whitespace-nowrap">
                {live.connected ? `Live · ${live.activeModel}` : 'Live · Offline'}
              </span>
              <span aria-hidden="true">·</span>
              <span className={`whitespace-nowrap ${companionConnected ? 'text-emerald-300' : 'text-slate-400'}`}>
                Windows: {companionConnected ? 'Connected' : 'Disconnected'}
              </span>
              {wake.active && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-cyan-300 whitespace-nowrap">Wake: {wake.voiceState}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAlertsOpen((v) => !v)}
              className="relative p-2 rounded-lg border border-white/10 text-slate-300 hover:text-white hover:bg-white/5 cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="w-4 h-4" />
              {recentAlerts.length > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-400" />
              )}
            </button>
            <button
              type="button"
              onClick={() =>
                updateConfig({ ...config, theme: config.theme === 'dark' ? 'light' : 'dark' })
              }
              className="p-2 rounded-lg border border-white/10 text-slate-300 hover:text-white hover:bg-white/5 cursor-pointer"
              aria-label="Toggle theme"
            >
              {config.theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={() =>
                updateConfig({ ...config, uiLanguage: config.uiLanguage === 'en' ? 'hi' : 'en' })
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs font-medium rounded-lg border border-white/10 text-slate-200 hover:bg-white/5 whitespace-nowrap cursor-pointer"
            >
              <Languages className="w-3.5 h-3.5" />
              {t.langSwitchLabel}
            </button>
            <button
              type="button"
              onClick={() => setTab('downloads')}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Windows App
            </button>
          </div>

          {alertsOpen && (
            <div className="absolute right-4 top-14 w-72 rounded-xl zeva-glass-strong p-4 shadow-2xl space-y-2 z-50">
              <div className="flex items-center justify-between text-xs font-semibold text-white">
                <span>Recent Alerts</span>
                <button
                  type="button"
                  onClick={() => setAlertsOpen(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              {recentAlerts.length === 0 ? (
                <p className="text-xs text-slate-400">No active errors or warnings.</p>
              ) : (
                recentAlerts.map((msg, i) => (
                  <p key={i} className="text-xs text-amber-200 bg-amber-950/30 border border-amber-500/30 rounded-lg p-2">
                    {msg}
                  </p>
                ))
              )}
            </div>
          )}
        </header>

        {/* Mobile Drawer */}
        <AnimatePresence>
          {mobileMenuOpen && (
            <motion.nav
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="lg:hidden overflow-hidden border-b border-white/10 bg-[#060A18]"
            >
              <div className="p-3 grid grid-cols-2 gap-1">
                {sidebarItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => {
                        setTab(item.key);
                        setMobileMenuOpen(false);
                      }}
                      className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium ${
                        tab === item.key ? 'bg-cyan-500/20 text-white' : 'text-slate-300'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </motion.nav>
          )}
        </AnimatePresence>

        {/* Main Scroll Workspace */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 space-y-5">
          {quotaWarning && (
            <div role="alert" className="flex items-start justify-between gap-4 rounded-xl px-4 py-3 bg-amber-950/40 border border-amber-600/50 text-xs text-amber-100">
              <span>{quotaWarning}</span>
              <button type="button" onClick={() => setQuotaWarning('')} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          {errorBanner && (
            <div role="alert" className="flex items-start justify-between gap-4 rounded-xl px-4 py-3 bg-rose-950/35 border border-rose-700/40 text-xs text-rose-200">
              <span>{errorBanner}</span>
              <button type="button" onClick={() => setErrorBanner('')} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}
          {statusNotice && !errorBanner && (
            <div className="flex items-start justify-between gap-4 rounded-xl px-4 py-2.5 bg-cyan-950/30 border border-cyan-500/30 text-xs text-cyan-100">
              <span>{statusNotice}</span>
              <button type="button" onClick={() => setStatusNotice('')} className="cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* HOME: Living Companion Dashboard */}
          {tab === 'home' && (
            <div className="grid grid-cols-1 xl:grid-cols-[1fr_300px] gap-6 items-start">
              <div className="space-y-6">
                {/* Living ZEVA Hero Centerpiece */}
                <section className="zeva-glass rounded-3xl p-6 sm:p-8 flex flex-col items-center text-center relative overflow-hidden">
                  <div className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[520px] h-[280px] rounded-full bg-gradient-to-r from-cyan-500/15 via-blue-500/15 to-purple-500/15 blur-3xl" />

                  <div className="relative flex flex-col items-center gap-3 w-full">
                    <div className="text-xs font-medium text-cyan-300 tracking-wide">
                      ZEVA · {zevaController.statusLabel}
                      {zevaConfig.emotionAdaptation && detectedEmotion !== 'neutral'
                        ? ` · Est. mood: ${getEmotionLabel(detectedEmotion)}`
                        : ''}
                    </div>

                    <ZevaRobot
                      state={zevaController.activeState}
                      activity={activeActivity}
                      config={zevaConfig}
                      audioLevelRef={activeAudioLevelRef}
                      sizePx={210}
                      applyConfigSize
                      onClick={() => {
                        if (isSleeping) setIsSleeping(false);
                        triggerActivity('wave', false);
                      }}
                      onDoubleClick={() => setTab('chat')}
                    />

                    <div className="max-w-xl space-y-1.5">
                      <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white text-balance">
                        {assistantTranscript ? 'ZEVA says:' : greetingText}
                      </h1>
                      {assistantTranscript && (
                        <div className="text-sm text-slate-200 leading-relaxed max-w-lg mx-auto">
                          <Markdown>{assistantTranscript}</Markdown>
                        </div>
                      )}
                      {!assistantTranscript && (
                        <p className="text-xs text-slate-400">
                          {ZEVA_SPEC.personalityModes[zevaConfig.personalityMode].label} · Click
                          ZEVA to greet or double-click to chat.
                        </p>
                      )}
                    </div>

                    <ZevaVoiceVisualizer
                      levelRef={activeAudioLevelRef}
                      active={live.state === 'listening' || live.state === 'speaking' || previewingVoice}
                      color={ZEVA_SPEC.accentColorPresets[zevaConfig.accentColor].primary}
                      secondaryColor={ZEVA_SPEC.accentColorPresets[zevaConfig.accentColor].secondary}
                      reducedMotion={zevaConfig.reducedMotion}
                      className="w-full max-w-xs mt-1"
                    />

                    {/* Ask ZEVA Input Row */}
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (!commandInput.trim() || processingFallback) return;
                        const text = commandInput;
                        setCommandInput('');
                        void submitCommand(text, 'text');
                      }}
                      className="w-full max-w-xl mt-2 flex items-center gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (!live.connected) handleStartAgent();
                          else live.toggleMute();
                        }}
                        className={`p-3 rounded-2xl border shrink-0 transition-colors cursor-pointer ${
                          live.connected && !live.muted
                            ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                            : 'bg-white/5 border-white/15 text-slate-200 hover:border-cyan-400/50'
                        }`}
                        title={live.connected ? (live.muted ? 'Unmute Mic' : 'Mute Mic') : 'Start Live Voice'}
                      >
                        {live.muted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                      </button>
                      <input
                        type="text"
                        value={commandInput}
                        onChange={(e) => setCommandInput(e.target.value)}
                        placeholder="Ask ZEVA in Hindi, Hinglish, Gujarati, or English..."
                        className="flex-1 min-w-0 px-4 py-3 text-sm rounded-2xl bg-[#050B18]/90 border border-white/15 text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                      />
                      <button
                        type="submit"
                        disabled={processingFallback || !commandInput.trim()}
                        className="inline-flex items-center gap-1.5 px-5 py-3 text-sm font-medium rounded-2xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 disabled:opacity-50 text-white shrink-0 cursor-pointer"
                      >
                        <Send className="w-4 h-4" />
                        Send
                      </button>
                    </form>
                  </div>
                </section>

                {/* Quick Actions Grid */}
                <section className="zeva-glass rounded-2xl p-5 space-y-3">
                  <h2 className="text-sm font-semibold text-white">Quick Actions</h2>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {homeQuickActions.map((qa) => {
                      const Icon = qa.icon;
                      return (
                        <button
                          key={qa.label}
                          type="button"
                          onClick={() => {
                            if (qa.kind === 'tools') setTab('tools');
                            else if (qa.kind === 'voice') {
                              setTab('voice');
                              if (!live.connected) handleStartAgent();
                            } else if (qa.command) {
                              void submitCommand(qa.command, 'quick');
                            }
                          }}
                          className="flex items-center gap-2.5 px-3.5 py-3 rounded-xl bg-white/5 border border-white/10 hover:border-cyan-400/45 hover:bg-cyan-500/10 text-left text-xs font-medium text-slate-200 transition-colors cursor-pointer"
                        >
                          <Icon className="w-4 h-4 text-cyan-300 shrink-0" />
                          <span className="truncate">{qa.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* User-Triggered Funny Activities & Tricks */}
                <section className="zeva-glass rounded-2xl p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-purple-400" />
                      ZEVA Tricks & Activities
                    </h2>
                    <span className="text-[11px] text-slate-400">
                      Try saying &quot;ZEVA dance karo&quot; or click a trick
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {QUICK_ACTIVITY_BUTTONS.map((actId) => {
                      const spec = ZEVA_ACTIVITIES[actId];
                      const active = activeActivity === actId;
                      return (
                        <button
                          key={actId}
                          type="button"
                          onClick={() => triggerActivity(actId, false)}
                          className={`whitespace-nowrap shrink-0 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                            active
                              ? 'bg-purple-500/25 border-purple-400/60 text-purple-100'
                              : 'bg-white/5 border-white/10 text-slate-300 hover:border-cyan-400/40 hover:text-white'
                          }`}
                        >
                          {spec.label}
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Active Task Progress & Recent Conversations */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  <TaskTimeline
                    plan={activeTaskPlan}
                    heading={`Task Agent (${taskCanonicalState})`}
                    onCancel={handleCancelActivePlan}
                  />

                  <section className="zeva-glass rounded-2xl p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-semibold text-white">Recent Conversations</h2>
                      <button
                        type="button"
                        onClick={() => setTab('chat')}
                        className="text-xs text-cyan-300 hover:underline cursor-pointer"
                      >
                        Open Chat
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {conversations.slice(0, 4).map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            setActiveConversationId(c.id);
                            setTab('chat');
                          }}
                          className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5 text-left text-xs cursor-pointer"
                        >
                          <span className="truncate text-slate-200 font-medium">{c.title}</span>
                          <span className="text-[10px] text-slate-400 tabular-nums shrink-0">
                            {c.messages.length} msg
                          </span>
                        </button>
                      ))}
                    </div>
                  </section>
                </div>
              </div>

              {/* Right Honest Status Rail */}
              <aside className="space-y-4">
                <section className="zeva-glass rounded-2xl p-5 space-y-3">
                  <h2 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">
                    System Status
                  </h2>
                  <div className="space-y-2.5 text-xs">
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">AI Service</span>
                      <span className={geminiServerConfigured ? 'text-emerald-300' : 'text-amber-300'}>
                        {geminiServerConfigured === null ? 'Checking…' : geminiServerConfigured ? 'Ready' : 'Key Missing'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">Windows Companion</span>
                      <span className={companionConnected ? 'text-emerald-300' : 'text-amber-300'}>
                        {companionConnected ? 'Connected' : 'Disconnected'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">Wake Word</span>
                      <span className={wake.active ? 'text-cyan-300' : 'text-slate-400'}>
                        {wake.active ? wake.voiceState : wake.supported ? 'Standby Off' : 'Unsupported'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">Microphone</span>
                      <span className="text-slate-200 capitalize">{wake.permissionState}</span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">Screen Read</span>
                      <span className="text-slate-200">
                        {config.permissions.allowScreenRead ? 'Prompt Required' : 'Disabled'}
                      </span>
                    </div>
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-400">Mode</span>
                      <span className="text-slate-200">
                        {config.connectionMode === 'remote' ? 'Remote Relay' : 'Local 127.0.0.1'}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleTestConnection()}
                    disabled={testingConnection}
                    className="w-full py-2 text-xs font-medium rounded-xl border border-white/15 text-slate-200 hover:bg-white/5 cursor-pointer"
                  >
                    {testingConnection ? 'Testing…' : 'Test Windows Connection'}
                  </button>
                </section>

                <section className="zeva-glass rounded-2xl p-5 space-y-3">
                  <h2 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">
                    Voice &amp; Language
                  </h2>
                  <select
                    aria-label="Spoken language"
                    value={config.language}
                    onChange={(e) =>
                      updateConfig({ ...config, language: e.target.value as CompanionConfig['language'] })
                    }
                    className="w-full px-3 py-2 text-xs rounded-lg bg-[#050B18] border border-white/15 text-white"
                  >
                    <option value="hi-IN">Hindi &amp; Hinglish (hi-IN)</option>
                    <option value="gu-IN">Gujarati (gu-IN)</option>
                    <option value="en-IN">English India (en-IN)</option>
                    <option value="en-US">English US (en-US)</option>
                  </select>
                  <div className="text-xs text-slate-400">
                    Voice: <span className="text-slate-200">{config.voiceName}</span> ·{' '}
                    Personality:{' '}
                    <span className="text-slate-200">
                      {ZEVA_SPEC.personalityModes[zevaConfig.personalityMode].label}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('settings')}
                    className="w-full py-2 text-xs font-medium rounded-xl bg-white/5 border border-white/10 text-cyan-200 hover:bg-white/10 cursor-pointer"
                  >
                    Customize ZEVA
                  </button>
                </section>

                <section className="zeva-glass rounded-2xl p-5 space-y-2.5">
                  <h2 className="text-xs font-semibold text-slate-200 uppercase tracking-wider">
                    Suggested Commands
                  </h2>
                  {QUICK_COMMANDS.slice(0, 5).map((cmd) => (
                    <button
                      key={cmd.label}
                      type="button"
                      onClick={() => void submitCommand(cmd.text, 'quick')}
                      className="w-full text-left px-3 py-2 rounded-lg bg-white/5 hover:bg-cyan-500/10 text-xs text-slate-300 hover:text-white truncate cursor-pointer"
                    >
                      {cmd.label}
                    </button>
                  ))}
                </section>
              </aside>
            </div>
          )}

          {/* CHAT ASSISTANT */}
          {tab === 'chat' && (
            <ZevaChatView
              conversations={conversations}
              activeConversationId={activeConv?.id || ''}
              zevaState={zevaController.activeState}
              zevaConfig={zevaConfig}
              audioLevelRef={activeAudioLevelRef}
              isGenerating={processingFallback}
              isListening={live.connected && !live.muted}
              onSelectConversation={(id) => setActiveConversationId(id)}
              onNewConversation={() => {
                const created = createConversation();
                updateConversationsState((prev) => [created, ...prev]);
                setActiveConversationId(created.id);
              }}
              onRenameConversation={(id, title) =>
                updateConversationsState((prev) => renameConversation(prev, id, title))
              }
              onDeleteConversation={(id) => {
                updateConversationsState((prev) => {
                  const next = deleteConversation(prev, id);
                  if (activeConversationId === id && next[0]) setActiveConversationId(next[0].id);
                  return next;
                });
              }}
              onSendMessage={(text, img) => void submitCommand(text, 'text', img)}
              onStopGeneration={() => {
                abortControllerRef.current?.abort();
                setProcessingFallback(false);
                stopPreviewAudio();
              }}
              onRegenerateLast={() => {
                const lastUser = [...(activeConv?.messages || [])].reverse().find((m) => m.role === 'user');
                if (lastUser) void submitCommand(lastUser.text, 'text');
              }}
              onSpeakMessage={(text) => void playVoicePreview(text)}
              onToggleVoice={() => {
                if (!live.connected) handleStartAgent();
                else live.toggleMute();
              }}
            />
          )}

          {/* VOICE ASSISTANT (Full Live Workspace) */}
          {tab === 'voice' && (
            <div className="space-y-6">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-5">
                <div>
                  <h1 className="text-2xl font-semibold text-white">Live Voice Conversation</h1>
                  <p className="text-xs text-slate-400 mt-1">
                    {live.connected ? `Live: ${live.activeModel}` : 'Live: Offline'} · Voice:{' '}
                    {config.voiceName} · Latency:{' '}
                    {live.latencyMs !== null ? `${live.latencyMs} ms` : '—'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleStartAgent}
                    disabled={live.connected || live.state === 'connecting'}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {live.connected ? t.liveActive : t.startAgent}
                  </button>
                  <button
                    type="button"
                    onClick={live.togglePause}
                    disabled={!live.connected}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-xl border border-white/15 text-slate-200 disabled:opacity-40 cursor-pointer"
                  >
                    {live.paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                    {live.paused ? t.resumeBtn : t.pauseBtn}
                  </button>
                  <button
                    type="button"
                    onClick={live.toggleMute}
                    disabled={!live.connected}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-xl border border-white/15 text-slate-200 disabled:opacity-40 cursor-pointer"
                  >
                    {live.muted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                    {live.muted ? t.unmuteMic : t.muteMic}
                  </button>
                  <button
                    type="button"
                    onClick={handleStopAgent}
                    className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-xl border border-white/15 text-slate-200 cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5" />
                    {t.stopAgent}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-5 zeva-glass rounded-2xl p-6 flex flex-col items-center gap-4">
                  <ZevaRobot
                    state={zevaController.activeState}
                    activity={activeActivity}
                    config={zevaConfig}
                    audioLevelRef={activeAudioLevelRef}
                    sizePx={190}
                    interactive={false}
                  />
                  <VoiceOrb
                    state={orbState}
                    audioLevelRef={live.audioLevelRef}
                    outputLevelRef={live.outputLevelRef}
                    muted={live.muted}
                    labelOverride={t.stateLabels[orbState]}
                  />
                  <div className="flex items-center gap-1 p-1 rounded-lg bg-[#050B18] border border-white/10">
                    {VOICE_STYLE_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateConfig({ ...config, voiceStyle: opt.id })}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                          config.voiceStyle === opt.id ? 'bg-blue-600 text-white' : 'text-slate-400'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </section>

                <section className="lg:col-span-7 zeva-glass rounded-2xl p-6 space-y-4">
                  <div>
                    <span className="text-xs text-slate-400">You said</span>
                    <p className="mt-1 text-sm text-white">{userTranscript || t.speechPlaceholder}</p>
                  </div>
                  <div className="border-t border-white/10 pt-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs text-cyan-300">ZEVA response</span>
                      {assistantTranscript && (
                        <button
                          type="button"
                          onClick={() => void playVoicePreview(assistantTranscript)}
                          className="inline-flex items-center gap-1 text-xs text-slate-300 hover:text-white cursor-pointer"
                        >
                          <Volume2 className="w-3.5 h-3.5" />
                          Replay
                        </button>
                      )}
                    </div>
                    <div className="mt-1 text-sm text-slate-100 leading-relaxed">
                      {assistantTranscript ? <Markdown>{assistantTranscript}</Markdown> : greetingText}
                    </div>
                    {searchNote && (
                      <p className="mt-3 text-xs text-amber-200 bg-amber-950/30 border border-amber-700/40 rounded-lg px-3 py-2">
                        {searchNote}
                      </p>
                    )}
                    {liveSources.length > 0 && (
                      <ul className="mt-3 space-y-1">
                        {liveSources.map((src) => (
                          <li key={src.url}>
                            <a
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:underline"
                            >
                              {src.title}
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <div className="border-t border-white/10 pt-4 text-xs text-slate-400">
                    <strong className="text-slate-200">Wake word:</strong> {wake.browserNote}
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => (wake.active ? wake.stopStandby() : wake.startStandby())}
                        className={`px-3 py-1.5 rounded-lg border text-xs font-medium cursor-pointer ${
                          wake.active
                            ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                            : 'bg-white/5 border-white/15 text-slate-200'
                        }`}
                      >
                        {wake.active ? 'Stop Wake Listener' : 'Enable Wake Word ("Hey ZEVA")'}
                      </button>
                      {wake.lastHeard && (
                        <span className="truncate text-[11px] text-slate-400">
                          Heard: {wake.lastHeard}
                        </span>
                      )}
                    </div>
                  </div>
                </section>
              </div>
            </div>
          )}

          {/* WINDOWS CONTROL */}
          {tab === 'windows_control' && (
            <div className="space-y-6">
              <div className="border-b border-white/10 pb-4 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-semibold text-white">Windows Computer Control</h1>
                  <p className="text-xs text-slate-400 mt-1">
                    Every app launch, Paint drawing, file save, and screen read requires explicit
                    approval before execution.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleTestConnection()}
                  disabled={testingConnection}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl bg-white/5 border border-white/15 text-slate-200 cursor-pointer"
                >
                  <Plug className="w-3.5 h-3.5" />
                  {testingConnection ? 'Testing…' : 'Test Connection'}
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {QUICK_COMMANDS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => void submitCommand(item.text, 'quick')}
                    className="zeva-glass rounded-xl p-4 text-left hover:border-cyan-400/45 transition-colors cursor-pointer"
                  >
                    <span className="block text-sm font-medium text-white">{item.label}</span>
                    <span className="block text-xs text-slate-400 mt-0.5">{item.category}</span>
                  </button>
                ))}
              </div>

              {lastPlan?.action_type === 'paint_draw' && lastPlan.draw_shape && (
                <div className="max-w-md zeva-glass rounded-2xl p-4">
                  <DrawingPreview
                    shape={lastPlan.draw_shape}
                    customStrokes={lastPlan.custom_strokes}
                    animate={false}
                  />
                </div>
              )}

              <ComputerUsePanel config={config} language={config.language} />

              <DiagnosticsView
                config={config}
                onConnectionResult={setConnection}
                onRequestPaintTest={() =>
                  stagePendingAction(
                    {
                      id: `${Date.now()}`,
                      type: 'paint_draw',
                      app: 'paint',
                      shape: 'house_scene',
                      userText: 'Diagnostics: Paint launch test',
                      planSummary: 'Open Microsoft Paint and draw the previewed house scene after approval.',
                      responseHi: 'Microsoft Paint टेस्ट के लिए प्रीव्यू तैयार है।',
                      responseEn: 'Ready to test Microsoft Paint launch.',
                    },
                    'paint_draw'
                  )
                }
              />
            </div>
          )}

          {/* TASK AGENT */}
          {tab === 'task_agent' && (
            <div className="space-y-6">
              <div className="border-b border-white/10 pb-4">
                <h1 className="text-2xl font-semibold text-white">Intelligent Task Agent</h1>
                <p className="text-xs text-slate-400 mt-1">
                  Current state: <span className="text-cyan-300 font-mono">{taskCanonicalState}</span> ·
                  Steps are never marked complete until actually executed and verified.
                </p>
              </div>
              <TaskTimeline
                plan={activeTaskPlan}
                heading="Active Multi-Step Plan"
                onCancel={handleCancelActivePlan}
              />
              {!activeTaskPlan && (
                <div className="zeva-glass rounded-2xl p-6 text-sm text-slate-300">
                  No active task plan right now. Try asking ZEVA &quot;Paint mein ghar banao&quot; or
                  &quot;Google par search karo latest AI news&quot;.
                </div>
              )}
            </div>
          )}

          {/* PLUGINS & TOOLS */}
          {tab === 'tools' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <DocumentStudioPanel
                uiLanguage={config.uiLanguage}
                heading={t.docStudioHeading}
                companionReady={companionConnected && config.permissions.allowDocumentSave}
                onSendToWindows={(filename, content) => {
                  if (!config.permissions.allowDocumentSave) {
                    setErrorBanner('Document saving is disabled in Settings > Pairing & Privacy.');
                    return;
                  }
                  stagePendingAction(
                    {
                      id: `${Date.now()}`,
                      type: 'save_document',
                      filename,
                      content,
                      userText: `Save generated file: ${filename}`,
                      planSummary: `Save ${filename} into the user-approved Windows folder.`,
                      responseHi: `${filename} को आपके चुने हुए Windows फ़ोल्डर में सेव करने की अनुमति चाहिए।`,
                      responseEn: `Approval required to save ${filename} to your Windows folder.`,
                    },
                    'create_document'
                  );
                }}
              />
              <BrowserAssistPanel
                heading={t.browserAssistHeading}
                onRequestOpenOfficial={(url, label) => {
                  if (!config.permissions.allowBrowserAssist) {
                    setErrorBanner('Browser assistance is disabled in Settings > Pairing & Privacy.');
                    return;
                  }
                  stagePendingAction(
                    {
                      id: `${Date.now()}`,
                      type: 'open_official_url',
                      officialUrl: url,
                      userText: `Open ${label}`,
                      planSummary: `Open official HTTPS page: ${label}. Complete verification, CAPTCHA, and consent personally.`,
                      responseHi: `${label} का आधिकारिक पेज खोला जा रहा है — पासवर्ड, OTP और CAPTCHA आप स्वयं पूरा करेंगे।`,
                      responseEn: `Opening ${label}. Complete verification and consent personally.`,
                    },
                    'browser_guide'
                  );
                }}
              />
            </div>
          )}

          {tab === 'devices' && (
            <DevicesView
              config={config}
              localConnection={connection}
              testingLocal={testingConnection}
              onUpdateConfig={updateConfig}
              onTestLocal={() => void handleTestConnection()}
              onUnpairLocal={() => void handleUnpairLocal()}
            />
          )}

          {tab === 'voice_diagnostics' && (
            <VoiceDiagnosticsView
              connected={live.connected}
              activeModel={live.activeModel}
              voiceMetrics={live.voiceMetrics}
              restMetrics={restMetrics}
              wakeSupported={wake.supported}
              wakeActive={wake.active}
              wakeMode={zevaConfig.wakeMode}
              wakeVoiceState={wake.voiceState}
              wakeBrowserNote={wake.browserNote}
              lastWakeLatencyMs={wake.lastWakeLatencyMs}
              lastEndOfSpeechMs={wake.lastEndOfSpeechMs}
              lastHeard={wake.lastHeard}
              wakeError={wake.lastError}
              bargeInEnabled={zevaConfig.bargeInEnabled}
              echoCancellation={config.echoCancellation}
              noiseSuppression={config.noiseSuppression}
              onStartLive={handleStartAgent}
              onStopLive={handleStopAgent}
              onInterrupt={() => {
                stopPreviewAudio();
                live.interruptPlayback();
              }}
              onPingLive={() => live.measurePing()}
              onResetMetrics={() => {
                live.resetMetrics();
                setRestMetrics({ commandMs: null, ttsFirstAudioMs: null, ttsCached: false });
              }}
              onToggleWakeStandby={() => {
                if (wake.active) wake.stopStandby();
                else {
                  setIsSleeping(false);
                  wake.startStandby();
                }
              }}
            />
          )}

          {tab === 'browser' && (
            <WorkflowsView
              mode="browser"
              companionConnected={companionConnected}
              companionUrl={config.baseUrl}
              pairingToken={config.pairingToken}
              onOpenSettings={() => setTab('settings')}
              onSendCommand={(prompt) => {
                setTab('chat');
                void submitCommand(prompt, 'text');
              }}
            />
          )}

          {tab === 'coding' && (
            <WorkflowsView
              mode="coding"
              companionConnected={companionConnected}
              companionUrl={config.baseUrl}
              pairingToken={config.pairingToken}
              onOpenSettings={() => setTab('settings')}
              onSendCommand={(prompt) => {
                setTab('chat');
                void submitCommand(prompt, 'text');
              }}
            />
          )}

          {tab === 'ai_models' && <AIModelsView />}

          {tab === 'permissions' && (
            <WorkflowsView
              mode="permissions"
              companionConnected={companionConnected}
              onOpenSettings={() => setTab('settings')}
              onSendCommand={(prompt) => {
                setTab('chat');
                void submitCommand(prompt, 'text');
              }}
            />
          )}

          {tab === 'knowledge' && (
            <KnowledgeLibraryView documents={knowledgeDocs} onChange={updateKnowledgeDocs} />
          )}

          {tab === 'history' && (
            <HistoryView
              items={history}
              onClear={() => {
                setHistory([]);
                try {
                  localStorage.removeItem(HISTORY_STORAGE_KEY);
                } catch {
                  // Ignore
                }
              }}
              onReplay={(text) => {
                setTab('home');
                void submitCommand(text, 'quick');
              }}
            />
          )}

          {tab === 'downloads' && <WindowsAppView />}

          {tab === 'help' && <ZevaHelpView />}

          {tab === 'settings' && (
            <ZevaSettingsView
              zevaConfig={zevaConfig}
              memoryItems={zevaMemory}
              companionConfig={config}
              connection={connection}
              testing={testingConnection}
              geminiServerConfigured={geminiServerConfigured}
              wakeSupported={wake.supported}
              wakeBrowserNote={wake.browserNote}
              wakePermissionState={wake.permissionState}
              previewingVoice={previewingVoice}
              syncingPrefs={syncingPrefs}
              syncMessage={syncMessage}
              onUpdateZeva={updateZevaConfig}
              onResetZeva={() => {
                setZevaConfig(DEFAULT_ZEVA_CONFIG);
                saveZevaConfig(DEFAULT_ZEVA_CONFIG);
                setSyncMessage('Reset ZEVA robot preferences to defaults.');
              }}
              onSyncPrefsToWindows={() => void handleSyncPrefsToWindows()}
              onAddMemory={(key, value) => {
                const next = [
                  { id: `m_${Date.now()}`, key, value, updatedAt: Date.now() },
                  ...zevaMemory.filter((m) => m.key.toLowerCase() !== key.toLowerCase()),
                ].slice(0, 40);
                setZevaMemory(next);
                saveZevaMemory(next);
              }}
              onDeleteMemory={(id) => {
                const next = zevaMemory.filter((m) => m.id !== id);
                setZevaMemory(next);
                saveZevaMemory(next);
              }}
              onClearMemory={() => {
                setZevaMemory([]);
                saveZevaMemory([]);
              }}
              onUpdateCompanion={updateConfig}
              onTestConnection={() => void handleTestConnection()}
              onUnpair={() => void handleUnpairLocal()}
              onClearHistory={() => {
                setHistory([]);
                try {
                  localStorage.removeItem(HISTORY_STORAGE_KEY);
                } catch {
                  // Ignore
                }
                setStatusNotice('Local task history deleted.');
              }}
              onPreviewVoice={() => void playVoicePreview()}
            />
          )}
        </main>

        {/* Bottom Compact Floating Companion Controls */}
        <div className="fixed bottom-3 inset-x-0 z-30 flex justify-center px-3 pointer-events-none">
          <div className="pointer-events-auto zeva-glass-strong rounded-2xl px-2.5 py-1.5 flex items-center gap-1 sm:gap-1.5 shadow-2xl shadow-black/60 max-w-full overflow-x-auto">
            <button
              type="button"
              onClick={() => {
                if (wake.active) {
                  wake.stopStandby();
                } else {
                  setIsSleeping(false);
                  wake.startStandby();
                }
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer ${
                wake.active ? 'bg-cyan-500/25 text-cyan-200' : 'hover:bg-white/10 text-slate-200'
              }`}
              title="Toggle browser Wake Word listener"
            >
              <Mic className="w-3.5 h-3.5" />
              {wake.active ? 'Wake On' : 'Wake ZEVA'}
            </button>
            <button
              type="button"
              onClick={() => {
                if (live.connected) live.toggleMute();
                else updateZevaConfig({ speechVolume: zevaConfig.speechVolume > 0 ? 0 : 0.9 });
              }}
              className="p-1.5 rounded-xl hover:bg-white/10 text-slate-200 shrink-0 cursor-pointer"
              title="Mute / Unmute"
            >
              {live.muted || zevaConfig.speechVolume === 0 ? (
                <MicOff className="w-3.5 h-3.5 text-amber-300" />
              ) : (
                <Volume2 className="w-3.5 h-3.5" />
              )}
            </button>
            <button
              type="button"
              onClick={handleStopAgent}
              className="p-1.5 rounded-xl hover:bg-white/10 text-slate-200 shrink-0 cursor-pointer"
              title="Stop Voice"
            >
              <Square className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setIsSleeping((s) => !s)}
              className={`p-1.5 rounded-xl shrink-0 cursor-pointer ${
                isSleeping ? 'bg-indigo-500/25 text-indigo-200' : 'hover:bg-white/10 text-slate-200'
              }`}
              title={isSleeping ? 'Wake ZEVA' : 'Sleep Mode'}
            >
              {isSleeping ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={() =>
                updateZevaConfig({
                  overlayEnabled: true,
                  freeMovement: !zevaConfig.freeMovement,
                })
              }
              className={`p-1.5 rounded-xl shrink-0 cursor-pointer ${
                zevaConfig.overlayEnabled && zevaConfig.freeMovement
                  ? 'bg-cyan-500/25 text-cyan-200'
                  : 'hover:bg-white/10 text-slate-200'
              }`}
              title="Toggle Floating Overlay Movement"
            >
              <Move className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setTab('chat')}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl hover:bg-white/10 text-[11px] text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Chat
            </button>
            <button
              type="button"
              onClick={() => void handleEmergencyStop()}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-[11px] font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer"
              title="Emergency Stop"
            >
              <OctagonAlert className="w-3.5 h-3.5" />
              Stop
            </button>
          </div>
        </div>
      </div>

      <ApprovalModal
        action={pendingAction}
        companionConnected={companionConnected}
        sending={sendingToCompanion}
        onApprove={() => void handleApprovePending()}
        onDeny={handleDenyPending}
      />

      <ZevaRobotOverlay
        visible={zevaConfig.overlayEnabled}
        state={zevaController.activeState}
        activity={activeActivity}
        statusLabel={zevaController.statusLabel}
        config={zevaConfig}
        isMuted={live.muted || zevaConfig.speechVolume === 0}
        isSleeping={isSleeping}
        audioLevelRef={activeAudioLevelRef}
        recentMessages={activeConv?.messages || []}
        onClose={() => updateZevaConfig({ overlayEnabled: false })}
        onOpenChat={() => setTab('chat')}
        onToggleMute={() => {
          if (live.connected) live.toggleMute();
          else updateZevaConfig({ speechVolume: zevaConfig.speechVolume > 0 ? 0 : 0.9 });
        }}
        onToggleSleep={() => setIsSleeping((s) => !s)}
        onToggleMovement={() => updateZevaConfig({ freeMovement: !zevaConfig.freeMovement })}
        onEmergencyStop={() => void handleEmergencyStop()}
        onUpdateConfig={updateZevaConfig}
        onWave={() => {
          if (isSleeping) setIsSleeping(false);
          triggerTransientState('WAKE_UP', 1600);
        }}
      />
    </div>
  );
}
