export type UILanguage = 'en' | 'hi';
export type LanguageCode = 'hi' | 'hinglish' | 'en' | 'gu';

export interface UIStrings {
  appName: string;
  nav: {
    assistant: string;
    devices: string;
    knowledge: string;
    history: string;
    diagnostics: string;
    windows: string;
    settings: string;
  };
  downloadApp: string;
  heroTitle: string;
  startAgent: string;
  liveActive: string;
  pauseBtn: string;
  resumeBtn: string;
  muteMic: string;
  unmuteMic: string;
  stopAgent: string;
  emergencyStop: string;
  responseHeading: string;
  replay: string;
  speechLabel: string;
  speechPlaceholder: string;
  inputPlaceholder: string;
  quickCommands: string;
  companionLabel: string;
  connected: string;
  disconnected: string;
  testConnection: string;
  voiceSettings: string;
  taskPlanHeading: string;
  docStudioHeading: string;
  browserAssistHeading: string;
  stateLabels: {
    offline: string;
    connecting: string;
    idle: string;
    listening: string;
    thinking: string;
    working: string;
    speaking: string;
    interrupted: string;
    paused: string;
    stopped: string;
  };
  voiceHintLive: string;
  voiceHintOffline: string;
  langSwitchLabel: string;
}

export const UI_STRINGS: Record<UILanguage, UIStrings> = {
  en: {
    appName: 'My AI Agent',
    nav: {
      assistant: 'Assistant',
      devices: 'Devices',
      knowledge: 'Knowledge',
      history: 'History',
      diagnostics: 'Diagnostics',
      windows: 'Windows App',
      settings: 'Settings',
    },
    downloadApp: 'Download App',
    heroTitle: 'Personal Voice AI Assistant',
    startAgent: 'Start Agent',
    liveActive: 'Live Active',
    pauseBtn: 'Pause',
    resumeBtn: 'Resume',
    muteMic: 'Mute Mic',
    unmuteMic: 'Unmute Mic',
    stopAgent: 'Stop',
    emergencyStop: 'Emergency Stop',
    responseHeading: 'Assistant Response',
    replay: 'Replay',
    speechLabel: 'Live Speech Transcript',
    speechPlaceholder: 'Your spoken or typed command will appear here.',
    inputPlaceholder: 'Type: Paint mein ghar banao, explain solar energy, draft a table...',
    quickCommands: 'Quick Commands',
    companionLabel: 'Windows Companion',
    connected: 'Connected',
    disconnected: 'Disconnected',
    testConnection: 'Test Connection',
    voiceSettings: 'Settings',
    taskPlanHeading: 'Task Progress Plan',
    docStudioHeading: 'Documents, Tables & Charts',
    browserAssistHeading: 'Browser & Form Helper',
    stateLabels: {
      offline: 'Offline',
      connecting: 'Connecting',
      idle: 'Ready',
      listening: 'Listening',
      thinking: 'Thinking',
      working: 'Working',
      speaking: 'Speaking',
      interrupted: 'Listening (Interrupted)',
      paused: 'Paused',
      stopped: 'Emergency Stop',
    },
    voiceHintLive:
      'Hands-free streaming active. Speak naturally in Hindi, Hinglish, Gujarati, or English — say "Stop" or "Wait" anytime.',
    voiceHintOffline:
      'Click Start Agent once to enable microphone permission and continuous real-time conversation.',
    langSwitchLabel: 'हिंदी',
  },
  hi: {
    appName: 'My AI Agent',
    nav: {
      assistant: 'सहायक',
      devices: 'डिवाइस',
      knowledge: 'ज्ञान भंडार',
      history: 'इतिहास',
      diagnostics: 'जांच',
      windows: 'विंडोज ऐप',
      settings: 'सेटिंग्स',
    },
    downloadApp: 'ऐप डाउनलोड',
    heroTitle: 'पर्सनल वॉइस AI असिस्टेंट',
    startAgent: 'एजेंट शुरू करें',
    liveActive: 'लाइव चालू',
    pauseBtn: 'रोकें',
    resumeBtn: 'जारी रखें',
    muteMic: 'माइक बंद',
    unmuteMic: 'माइक चालू',
    stopAgent: 'स्टॉप',
    emergencyStop: 'इमरजेंसी स्टॉप',
    responseHeading: 'असिस्टेंट का जवाब',
    replay: 'फिर सुनें',
    speechLabel: 'लाइव आवाज़ ट्रांसक्रिप्ट',
    speechPlaceholder: 'आपकी बोली या लिखी हुई कमांड यहाँ दिखेगी।',
    inputPlaceholder: 'लिखें: Paint mein ghar banao, टेबल बनाएं, या कोई सवाल पूछें...',
    quickCommands: 'त्वरित कमांड',
    companionLabel: 'विंडोज साथी ऐप',
    connected: 'कनेक्टेड',
    disconnected: 'डिस्कनेक्टेड',
    testConnection: 'कनेक्शन जांचें',
    voiceSettings: 'सेटिंग्स',
    taskPlanHeading: 'कार्य प्रगति योजना',
    docStudioHeading: 'डॉक्यूमेंट, टेबल और चार्ट',
    browserAssistHeading: 'ब्राउज़र व फ़ॉर्म सहायता',
    stateLabels: {
      offline: 'ऑफ़लाइन',
      connecting: 'जुड़ रहा है',
      idle: 'तैयार',
      listening: 'सुन रहा है',
      thinking: 'सोच रहा है',
      working: 'काम कर रहा है',
      speaking: 'बोल रहा है',
      interrupted: 'बीच में सुना',
      paused: 'रुका हुआ',
      stopped: 'इमरजेंसी स्टॉप',
    },
    voiceHintLive:
      'लगातार वॉइस बातचीत चालू है। हिंदी, हिंग्लिश, गुजराती या अंग्रेज़ी में बोलें — कभी भी "रोको" या "Stop" कहें।',
    voiceHintOffline:
      'माइक्रोफ़ोन अनुमति देने और लगातार हिंदी बातचीत शुरू करने के लिए "एजेंट शुरू करें" दबाएं।',
    langSwitchLabel: 'English',
  },
};
