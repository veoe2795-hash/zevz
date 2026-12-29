export type AgentState =
  | 'offline'
  | 'connecting'
  | 'idle'
  | 'listening'
  | 'thinking'
  | 'working'
  | 'speaking'
  | 'interrupted'
  | 'paused'
  | 'stopped';

export type AllowedApp = 'paint' | 'chrome' | 'notepad' | 'calculator';

export type AllowedShape =
  | 'house'
  | 'house_scene'
  | 'tree'
  | 'circle'
  | 'square'
  | 'line'
  | 'star'
  | 'flower'
  | 'car';

export type ActionType =
  | 'open_app'
  | 'paint_draw'
  | 'web_search'
  | 'answer_question'
  | 'create_document'
  | 'open_downloads_video'
  | 'browser_guide'
  | 'read_screen'
  | 'unsupported';

export type VoiceStyle = 'Friendly' | 'Professional' | 'Relaxed';
export type AnswerLength = 'short' | 'detailed';
export type ConnectionMode = 'local' | 'remote';

export interface VoiceOption {
  id: string;
  label: string;
  gender: 'Female' | 'Male';
  description: string;
}

export const VOICE_OPTIONS: VoiceOption[] = [
  {
    id: 'Kore',
    label: 'Kore',
    gender: 'Female',
    description: 'Warm, smooth, and expressive for Hindi & English',
  },
  {
    id: 'Zephyr',
    label: 'Zephyr',
    gender: 'Female',
    description: 'Bright, friendly conversational tone',
  },
  {
    id: 'Aoede',
    label: 'Aoede',
    gender: 'Female',
    description: 'Calm, natural storytelling cadence',
  },
  {
    id: 'Leda',
    label: 'Leda',
    gender: 'Female',
    description: 'Soft, caring companion voice',
  },
  {
    id: 'Puck',
    label: 'Puck',
    gender: 'Male',
    description: 'Upbeat, natural, and energetic',
  },
  {
    id: 'Charon',
    label: 'Charon',
    gender: 'Male',
    description: 'Deep, steady, and professional',
  },
  {
    id: 'Fenrir',
    label: 'Fenrir',
    gender: 'Male',
    description: 'Confident, clear conversational voice',
  },
  {
    id: 'Orus',
    label: 'Orus',
    gender: 'Male',
    description: 'Warm, balanced, and approachable',
  },
];

export const VOICE_STYLE_OPTIONS: Array<{
  id: VoiceStyle;
  label: string;
  description: string;
}> = [
  {
    id: 'Friendly',
    label: 'Friendly',
    description: 'Warm, caring, respectful Hindi tone',
  },
  {
    id: 'Professional',
    label: 'Professional',
    description: 'Clear, polite, focused responses',
  },
  {
    id: 'Relaxed',
    label: 'Relaxed',
    description: 'Calm, unhurried, easygoing pace',
  },
];

export interface SearchSource {
  title: string;
  url: string;
}

export interface DrawingStroke {
  label: string;
  color: string;
  points: Array<[number, number]>;
}

export interface AgentPlanResponse {
  action_type: ActionType;
  target_app: AllowedApp | '';
  draw_shape: AllowedShape | '';
  custom_strokes?: DrawingStroke[];
  search_query: string;
  response_hi: string;
  response_en: string;
  plan_summary: string;
  sources: SearchSource[];
  search_unavailable_reason?: string;
  knowledge_used?: string[];
  official_url?: string;
}

export interface PendingDesktopAction {
  id: string;
  type:
    | 'open_app'
    | 'paint_draw'
    | 'paint_draw_plan'
    | 'open_google_search'
    | 'save_document'
    | 'open_downloads_video'
    | 'open_official_url'
    | 'read_screen';
  app?: AllowedApp;
  shape?: AllowedShape;
  customStrokes?: DrawingStroke[];
  query?: string;
  filename?: string;
  content?: string;
  videoName?: string;
  officialUrl?: string;
  userText: string;
  planSummary: string;
  responseHi: string;
  responseEn: string;
  sources?: SearchSource[];
}

export type TaskStatus =
  | 'completed'
  | 'approved'
  | 'denied'
  | 'disconnected'
  | 'blocked'
  | 'cancelled'
  | 'error';

export interface TaskHistoryItem {
  id: string;
  timestamp: string;
  source: 'voice' | 'text' | 'quick';
  language: string;
  userText: string;
  actionType: ActionType;
  targetLabel: string;
  responseHi: string;
  responseEn: string;
  status: TaskStatus;
  detail: string;
  sources?: SearchSource[];
  latencyMs?: number;
}

export interface CompanionConfig {
  baseUrl: string;
  pairingToken: string;
  language: 'hi-IN' | 'gu-IN' | 'en-IN' | 'en-US';
  uiLanguage: 'en' | 'hi';
  theme: 'dark' | 'light';
  floatingRobotEnabled: boolean;
  voiceName: string;
  voiceStyle: VoiceStyle;
  answerLength: AnswerLength;
  autoSpeakHindi: boolean;
  echoCancellation: boolean;
  noiseSuppression: boolean;
  echoGuard: boolean;
  micSensitivity: number; // 0.01 to 0.25 RMS threshold for deliberate speech / barge-in
  silenceDurationMs: number; // 600 to 2500 ms wait after user pauses speaking
  connectionMode: ConnectionMode;
  selectedRemoteDeviceId: string;
  permissions: {
    allowPaintControl: boolean;
    allowDocumentSave: boolean;
    allowDownloadsVideo: boolean;
    allowBrowserAssist: boolean;
    allowScreenRead: boolean;
  };
  requireApproval: true;
}

export interface CompanionConnectionResult {
  reachable: boolean;
  authenticated: boolean;
  statusText: string;
  binding?: string;
  activeWindow?: string;
  allowedApps?: string[];
  allowedShapes?: string[];
  geminiKeyConfigured?: boolean;
  hint?: string;
}

export const ALLOWED_APPS: Array<{ id: AllowedApp; label: string; sample: string }> = [
  { id: 'paint', label: 'Microsoft Paint', sample: 'Paint kholo' },
  { id: 'chrome', label: 'Google Chrome', sample: 'Chrome kholo' },
  { id: 'notepad', label: 'Notepad', sample: 'Notepad kholo' },
  { id: 'calculator', label: 'Calculator', sample: 'Calculator kholo' },
];

export const ALLOWED_SHAPES: Array<{ id: AllowedShape; label: string }> = [
  { id: 'house_scene', label: 'House, Tree & Sun' },
  { id: 'house', label: 'House' },
  { id: 'tree', label: 'Tree' },
  { id: 'car', label: 'Car' },
  { id: 'flower', label: 'Flower' },
  { id: 'star', label: 'Star' },
  { id: 'circle', label: 'Circle' },
  { id: 'square', label: 'Square' },
  { id: 'line', label: 'Diagonal Line' },
];

export const QUICK_COMMANDS: Array<{ label: string; text: string; category: string }> = [
  { label: 'Paint kholo', text: 'Paint kholo', category: 'App' },
  { label: 'Paint mein ghar banao', text: 'Paint mein ghar banao', category: 'Draw' },
  { label: 'घर की ड्राइंग बनाओ', text: 'घर की ड्राइंग बनाओ', category: 'Draw' },
  { label: 'Paint mein car banao', text: 'Paint mein car banao', category: 'Draw' },
  { label: 'ગુજરાતીમાં વાત કરો', text: 'કેમ છો? મને ગુજરાતીમાં તમારો પરિચય આપો.', category: 'Gujarati' },
  { label: 'Screen dekho & batao', text: 'Meri screen dekho aur batao kya dikh raha hai', category: 'Vision' },
  { label: 'Downloads video chalao', text: 'Downloads folder kholo aur latest video chalao', category: 'Media' },
  { label: 'Chrome kholo', text: 'Chrome kholo', category: 'App' },
  {
    label: 'Google par search karo',
    text: 'Google par search karo latest AI news in India',
    category: 'Search',
  },
];

export interface OpenSourceLibraryInfo {
  name: string;
  layer: 'Website' | 'Windows Companion';
  license: string;
  purpose: string;
}

export const OPEN_SOURCE_LIBRARIES: OpenSourceLibraryInfo[] = [
  { name: 'Next.js & React', layer: 'Website', license: 'MIT', purpose: 'Web framework & UI rendering' },
  { name: 'Tailwind CSS', layer: 'Website', license: 'MIT', purpose: 'Responsive dark & light styling' },
  { name: 'Motion (motion/react)', layer: 'Website', license: 'MIT', purpose: 'Robot & state animations' },
  { name: 'Lucide React', layer: 'Website', license: 'ISC', purpose: 'UI icons' },
  { name: 'CustomTkinter', layer: 'Windows Companion', license: 'MIT', purpose: 'Modern desktop GUI & floating robot' },
  { name: 'Pillow (PIL)', layer: 'Windows Companion', license: 'HPND', purpose: 'Permission-based screenshot capture' },
  { name: 'PyAutoGUI', layer: 'Windows Companion', license: 'BSD-3-Clause', purpose: 'Visible failsafe Paint drawing' },
  { name: 'SpeechRecognition', layer: 'Windows Companion', license: 'BSD-3-Clause', purpose: 'Hindi, Gujarati & English voice input' },
  { name: 'pyttsx3', layer: 'Windows Companion', license: 'MPL-2.0', purpose: 'Offline desktop speech fallback' },
  { name: 'gTTS', layer: 'Windows Companion', license: 'MIT', purpose: 'Online Hindi/Gujarati speech synthesis' },
  { name: 'keyring', layer: 'Windows Companion', license: 'MIT', purpose: 'Windows Credential Manager storage' },
  { name: 'PyInstaller & Inno Setup', layer: 'Windows Companion', license: 'GPL/Exception & Inno License', purpose: 'Standalone EXE & per-user installer' },
];

function circleStroke(
  cx: number,
  cy: number,
  r: number,
  label: string,
  color: string,
  steps = 36
): DrawingStroke {
  const points: Array<[number, number]> = [];
  for (let i = 0; i <= steps; i++) {
    const angle = (2 * Math.PI * i) / steps;
    points.push([
      Math.round((cx + r * Math.cos(angle)) * 10) / 10,
      Math.round((cy + r * Math.sin(angle)) * 10) / 10,
    ]);
  }
  return { label, color, points };
}

/**
 * Exact 0..1000 x 0..600 stroke coordinates matching windows_companion/actions.py
 * so the website approval preview matches what MS Paint will actually draw.
 */
export function getDrawingStrokes(shape: AllowedShape): DrawingStroke[] {
  if (shape === 'house') {
    return [
      {
        label: 'Walls',
        color: '#1E3A8A',
        points: [
          [320, 280],
          [680, 280],
          [680, 500],
          [320, 500],
          [320, 280],
        ],
      },
      {
        label: 'Roof',
        color: '#B91C1C',
        points: [
          [280, 280],
          [500, 120],
          [720, 280],
          [280, 280],
        ],
      },
      {
        label: 'Door',
        color: '#78350F',
        points: [
          [465, 500],
          [465, 390],
          [535, 390],
          [535, 500],
        ],
      },
      {
        label: 'Left Window',
        color: '#0284C7',
        points: [
          [360, 330],
          [430, 330],
          [430, 400],
          [360, 400],
          [360, 330],
        ],
      },
      {
        label: 'Right Window',
        color: '#0284C7',
        points: [
          [570, 330],
          [640, 330],
          [640, 400],
          [570, 400],
          [570, 330],
        ],
      },
      {
        label: 'Chimney',
        color: '#475569',
        points: [
          [595, 190],
          [595, 125],
          [640, 125],
          [640, 222],
        ],
      },
    ];
  }

  if (shape === 'house_scene') {
    return [
      ...getDrawingStrokes('house'),
      { label: 'Ground', color: '#15803D', points: [[80, 500], [920, 500]] },
      {
        label: 'Tree Trunk',
        color: '#713F12',
        points: [
          [170, 500],
          [170, 355],
          [205, 355],
          [205, 500],
        ],
      },
      circleStroke(188, 305, 65, 'Tree Leaves', '#16A34A'),
      circleStroke(820, 130, 42, 'Sun', '#D97706'),
    ];
  }

  if (shape === 'tree') {
    return [
      { label: 'Ground', color: '#15803D', points: [[250, 510], [750, 510]] },
      {
        label: 'Trunk',
        color: '#713F12',
        points: [
          [465, 510],
          [465, 315],
          [535, 315],
          [535, 510],
        ],
      },
      circleStroke(500, 240, 105, 'Crown', '#16A34A'),
      circleStroke(430, 270, 62, 'Left Foliage', '#15803D'),
      circleStroke(570, 270, 62, 'Right Foliage', '#15803D'),
    ];
  }

  if (shape === 'car') {
    return [
      { label: 'Road', color: '#475569', points: [[80, 470], [920, 470]] },
      {
        label: 'Car Body',
        color: '#2563EB',
        points: [
          [200, 415],
          [200, 330],
          [320, 320],
          [390, 230],
          [620, 230],
          [690, 320],
          [800, 330],
          [800, 415],
          [200, 415],
        ],
      },
      {
        label: 'Window Divider',
        color: '#0284C7',
        points: [[505, 235], [505, 320]],
      },
      {
        label: 'Side Window Line',
        color: '#0284C7',
        points: [[335, 320], [675, 320]],
      },
      circleStroke(325, 420, 50, 'Front Wheel', '#1E293B', 28),
      circleStroke(675, 420, 50, 'Rear Wheel', '#1E293B', 28),
    ];
  }

  if (shape === 'flower') {
    const strokes: DrawingStroke[] = [
      { label: 'Stem', color: '#15803D', points: [[500, 300], [500, 540]] },
      { label: 'Left Leaf', color: '#16A34A', points: [[500, 440], [420, 405], [440, 455], [500, 440]] },
      { label: 'Right Leaf', color: '#16A34A', points: [[500, 420], [580, 385], [560, 435], [500, 420]] },
    ];
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      strokes.push(
        circleStroke(500 + Math.cos(a) * 68, 250 + Math.sin(a) * 68, 42, `Petal ${i + 1}`, '#EC4899', 24)
      );
    }
    strokes.push(circleStroke(500, 250, 38, 'Center', '#F59E0B', 24));
    return strokes;
  }

  if (shape === 'star') {
    const pts: Array<[number, number]> = [];
    for (let i = 0; i <= 10; i++) {
      const r = i % 2 === 0 ? 170 : 72;
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      pts.push([Math.round(500 + r * Math.cos(angle)), Math.round(300 + r * Math.sin(angle))]);
    }
    return [{ label: 'Star', color: '#D97706', points: pts }];
  }

  if (shape === 'circle') {
    return [circleStroke(500, 300, 160, 'Circle', '#2563EB', 48)];
  }

  if (shape === 'square') {
    return [
      {
        label: 'Square',
        color: '#2563EB',
        points: [
          [320, 140],
          [680, 140],
          [680, 460],
          [320, 460],
          [320, 140],
        ],
      },
    ];
  }

  return [{ label: 'Diagonal Line', color: '#2563EB', points: [[220, 450], [780, 150]] }];
}
