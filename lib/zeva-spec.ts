import rawSpec from '@/windows_companion/zeva_robot_spec.json';

export type ZevaState =
  | 'IDLE'
  | 'SLEEPING'
  | 'WAKE_UP'
  | 'LISTENING'
  | 'THINKING'
  | 'SPEAKING'
  | 'HAPPY'
  | 'LAUGHING'
  | 'EXCITED'
  | 'CURIOUS'
  | 'CONFUSED'
  | 'CARING'
  | 'SURPRISED'
  | 'WORKING'
  | 'SEARCHING'
  | 'DRAWING'
  | 'SUCCESS'
  | 'ERROR'
  | 'WAITING'
  | 'GOODBYE';

export type ZevaEmotion =
  | 'happy'
  | 'excited'
  | 'curious'
  | 'neutral'
  | 'confused'
  | 'frustrated'
  | 'sad'
  | 'worried'
  | 'tired'
  | 'playful'
  | 'serious';

export type ZevaMotionMode =
  | 'calm'
  | 'normal'
  | 'playful'
  | 'energetic'
  | 'work'
  | 'focus'
  | 'stationary'
  | 'sleep';

export type ZevaPersonalityMode =
  | 'friendly'
  | 'professional'
  | 'creative'
  | 'study'
  | 'coding'
  | 'calm'
  | 'playful'
  | 'minimal';

export type ZevaVoiceState =
  | 'DISABLED'
  | 'STANDBY'
  | 'WAKE_DETECTED'
  | 'LISTENING'
  | 'PROCESSING'
  | 'SPEAKING'
  | 'INTERRUPTED'
  | 'ERROR';

export type ZevaWakeMode =
  | 'wake_word'
  | 'continuous'
  | 'push_to_talk'
  | 'manual'
  | 'text_only'
  | 'sleep';

export type ZevaTaskState =
  | 'CREATED'
  | 'UNDERSTANDING'
  | 'PLANNING'
  | 'WAITING_FOR_APPROVAL'
  | 'RUNNING'
  | 'PAUSED'
  | 'VERIFYING'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED';

export type ZevaEyeColorKey = 'cyan' | 'blue' | 'purple' | 'mint' | 'rose';
export type ZevaAccentColorKey = 'cyan_purple' | 'electric_blue' | 'violet_pulse' | 'mint_sky';
export type ZevaQualityMode = 'high' | 'balanced' | 'low';

export interface ZevaStateSpec {
  label: string;
  eyeShape: string;
  eyebrowShape: string;
  mouthShape: string;
  pupilOffset: [number, number];
  blinkIntervalMs: number;
  headTiltDeg: number;
  bodyBobPx: number;
  bodyBobPeriodMs: number;
  handPose: string;
  glowColor: string;
  glowIntensity: number;
  blush: number;
  transitionMs: number;
  voiceStyle: string;
}

export interface ZevaRobotConfig {
  // Appearance
  size: number; // 0.65 - 1.35 scale multiplier
  glowIntensity: number; // 0.2 - 1.0
  eyeColor: ZevaEyeColorKey;
  accentColor: ZevaAccentColorKey;
  quality: ZevaQualityMode;
  expressionIntensity: number; // 0.3 - 1.25
  pointerTracking: boolean;
  disableFlashing: boolean;
  // Movement
  motionMode: ZevaMotionMode;
  movementSpeed: number; // 0.3 - 1.5
  hoverEnabled: boolean;
  freeMovement: boolean;
  boundariesEnabled: boolean;
  multiMonitorAware: boolean;
  overlayEnabled: boolean;
  overlayPinned: boolean;
  overlayPosition: { x: number; y: number } | null;
  reducedMotion: boolean;
  // Voice & Wake Word
  wakeMode: ZevaWakeMode;
  wakeWordSensitivity: number; // 0.3 - 1.0
  activationSound: boolean;
  bargeInEnabled: boolean;
  speechRate: number; // 0.75 - 1.35
  speechVolume: number; // 0.0 - 1.0
  microphoneDeviceId: string;
  // Personality & Memory
  personalityMode: ZevaPersonalityMode;
  customInstructions: string;
  emotionAdaptation: boolean;
  memoryEnabled: boolean;
}

export interface ZevaMemoryItem {
  id: string;
  key: string;
  value: string;
  updatedAt: number;
}

export const ZEVA_SPEC = rawSpec as unknown as {
  identity: {
    name: string;
    displayName: string;
    tagline: string;
    version: string;
    presentation: string;
  };
  palette: Record<string, string>;
  eyeColorPresets: Record<ZevaEyeColorKey, { label: string; primary: string; secondary: string }>;
  accentColorPresets: Record<ZevaAccentColorKey, { label: string; primary: string; secondary: string; glow: string }>;
  wakePhrases: string[];
  states: Record<ZevaState, ZevaStateSpec>;
  movementModes: Record<ZevaMotionMode, { label: string; speed: number; rangePx: number; roamIntervalMs: number; description: string }>;
  activities?: Record<string, { label: string; durationMs: number; state: ZevaState; replyHi: string }>;
  personalityModes: Record<ZevaPersonalityMode, { label: string; tone: string }>;
  emotionToState: Record<ZevaEmotion, ZevaState>;
};

export const ZEVA_ALL_STATES = Object.keys(ZEVA_SPEC.states) as ZevaState[];
export const ZEVA_ALL_MOVEMENT_MODES = Object.keys(ZEVA_SPEC.movementModes) as ZevaMotionMode[];
export const ZEVA_ALL_PERSONALITIES = Object.keys(ZEVA_SPEC.personalityModes) as ZevaPersonalityMode[];

export const DEFAULT_ZEVA_CONFIG: ZevaRobotConfig = {
  size: 1.0,
  glowIntensity: 0.78,
  eyeColor: 'cyan',
  accentColor: 'cyan_purple',
  quality: 'high',
  expressionIntensity: 1.0,
  pointerTracking: true,
  disableFlashing: false,
  motionMode: 'normal',
  movementSpeed: 0.8,
  hoverEnabled: true,
  freeMovement: false,
  boundariesEnabled: true,
  multiMonitorAware: true,
  overlayEnabled: false,
  overlayPinned: true,
  overlayPosition: null,
  reducedMotion: false,
  wakeMode: 'push_to_talk',
  wakeWordSensitivity: 0.7,
  activationSound: true,
  bargeInEnabled: true,
  speechRate: 1.0,
  speechVolume: 0.9,
  microphoneDeviceId: 'default',
  personalityMode: 'friendly',
  customInstructions: '',
  emotionAdaptation: true,
  memoryEnabled: true,
};

export const ZEVA_CONFIG_STORAGE_KEY = 'zeva_robot_config_v3';
export const ZEVA_MEMORY_STORAGE_KEY = 'zeva_memory_prefs_v3';
export const ZEVA_CONVERSATIONS_STORAGE_KEY = 'zeva_conversations_v3';

export function loadZevaConfig(): ZevaRobotConfig {
  if (typeof window === 'undefined') return DEFAULT_ZEVA_CONFIG;
  try {
    const raw = window.localStorage.getItem(ZEVA_CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_ZEVA_CONFIG;
    const parsed = JSON.parse(raw) as Partial<ZevaRobotConfig>;
    return {
      ...DEFAULT_ZEVA_CONFIG,
      ...parsed,
      size: clamp(Number(parsed.size ?? DEFAULT_ZEVA_CONFIG.size), 0.65, 1.35),
      glowIntensity: clamp(Number(parsed.glowIntensity ?? DEFAULT_ZEVA_CONFIG.glowIntensity), 0.2, 1.0),
      expressionIntensity: clamp(Number(parsed.expressionIntensity ?? DEFAULT_ZEVA_CONFIG.expressionIntensity), 0.3, 1.25),
      movementSpeed: clamp(Number(parsed.movementSpeed ?? DEFAULT_ZEVA_CONFIG.movementSpeed), 0.3, 1.5),
      wakeWordSensitivity: clamp(Number(parsed.wakeWordSensitivity ?? DEFAULT_ZEVA_CONFIG.wakeWordSensitivity), 0.3, 1.0),
      speechRate: clamp(Number(parsed.speechRate ?? DEFAULT_ZEVA_CONFIG.speechRate), 0.75, 1.35),
      speechVolume: clamp(Number(parsed.speechVolume ?? DEFAULT_ZEVA_CONFIG.speechVolume), 0.0, 1.0),
      eyeColor: parsed.eyeColor && parsed.eyeColor in ZEVA_SPEC.eyeColorPresets ? parsed.eyeColor : DEFAULT_ZEVA_CONFIG.eyeColor,
      accentColor: parsed.accentColor && parsed.accentColor in ZEVA_SPEC.accentColorPresets ? parsed.accentColor : DEFAULT_ZEVA_CONFIG.accentColor,
      motionMode: parsed.motionMode && parsed.motionMode in ZEVA_SPEC.movementModes ? parsed.motionMode : DEFAULT_ZEVA_CONFIG.motionMode,
      personalityMode: parsed.personalityMode && parsed.personalityMode in ZEVA_SPEC.personalityModes ? parsed.personalityMode : DEFAULT_ZEVA_CONFIG.personalityMode,
      customInstructions: typeof parsed.customInstructions === 'string' ? parsed.customInstructions.slice(0, 600) : '',
    };
  } catch {
    return DEFAULT_ZEVA_CONFIG;
  }
}

export function saveZevaConfig(config: ZevaRobotConfig): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ZEVA_CONFIG_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore storage quota errors
  }
}

export function loadZevaMemory(): ZevaMemoryItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ZEVA_MEMORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 40) : [];
  } catch {
    return [];
  }
}

export function saveZevaMemory(items: ZevaMemoryItem[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ZEVA_MEMORY_STORAGE_KEY, JSON.stringify(items.slice(0, 40)));
  } catch {
    // ignore storage quota errors
  }
}

export function summarizeMemoryForPrompt(items: ZevaMemoryItem[], enabled: boolean): string {
  if (!enabled || items.length === 0) return '';
  return items
    .slice(0, 12)
    .map((m) => `${m.key.trim()}: ${m.value.trim()}`)
    .join('; ');
}

export function extractCompanionSafePrefs(config: ZevaRobotConfig): Record<string, unknown> {
  return {
    size: config.size,
    glowIntensity: config.glowIntensity,
    eyeColor: config.eyeColor,
    accentColor: config.accentColor,
    motionMode: config.motionMode,
    movementSpeed: config.movementSpeed,
    hoverEnabled: config.hoverEnabled,
    reducedMotion: config.reducedMotion,
    personalityMode: config.personalityMode,
    emotionAdaptation: config.emotionAdaptation,
    wakeMode: config.wakeMode,
    speechRate: config.speechRate,
  };
}

function clamp(v: number, min: number, max: number): number {
  if (Number.isNaN(v)) return min;
  return Math.max(min, Math.min(max, v));
}
