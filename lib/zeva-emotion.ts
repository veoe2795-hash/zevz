import { ZEVA_SPEC, type ZevaEmotion, type ZevaPersonalityMode, type ZevaState } from './zeva-spec';
import type { LanguageCode } from './i18n';

export interface EmotionEstimate {
  emotion: ZevaEmotion;
  confidence: 'estimate';
  suggestedState: ZevaState;
  label: string;
}

const EMOTION_LABELS: Record<ZevaEmotion, string> = {
  happy: 'Happy',
  excited: 'Excited',
  curious: 'Curious',
  neutral: 'Calm',
  confused: 'Confused',
  frustrated: 'Frustrated',
  sad: 'Low / Sad',
  worried: 'Worried',
  tired: 'Tired',
  playful: 'Playful',
  serious: 'Focused',
};

const EMOTION_PATTERNS: Array<{ emotion: ZevaEmotion; patterns: RegExp[] }> = [
  {
    emotion: 'excited',
    patterns: [/\b(awesome|amazing|woohoo|yay|super excited|fantastic|brilliant|mast|zabardast|shandaar)\b/i, /!{2,}/, /वाह|मज़ा आ गया|ज़बरदस्त/],
  },
  {
    emotion: 'playful',
    patterns: [/\b(haha|hehe|lol|joke|funny|mazak|chutkula|hasao|funny baat)\b/i, /हाहा|मज़ाक|जोक|हंसाओ/],
  },
  {
    emotion: 'frustrated',
    patterns: [/\b(annoying|frustrated|broken|not working again|hate this|irritated|bakwas|gussa|pareshan|kaam nahi kar raha)\b/i, /गुस्सा|परेशान|काम नहीं कर रहा/],
  },
  {
    emotion: 'worried',
    patterns: [/\b(worried|anxious|scared|nervous|dar lag|chinta|tension|afraid)\b/i, /चिंता|डर|टेंशन/],
  },
  {
    emotion: 'sad',
    patterns: [/\b(sad|upset|unhappy|lonely|down|dukhi|udaas|bura lag)\b/i, /दुखी|उदास|बुरा लग/],
  },
  {
    emotion: 'tired',
    patterns: [/\b(tired|exhausted|sleepy|burnout|thak gaya|thakan|neend|sone jaa)\b/i, /थक गया|थक गई|नींद|आराम/],
  },
  {
    emotion: 'confused',
    patterns: [/\b(confused|don't understand|dont understand|what do you mean|samajh nahi|samjha nahi|kya matlab|unclear)\b/i, /समझ नहीं|क्या मतलब|कन्फ्यूज़/],
  },
  {
    emotion: 'happy',
    patterns: [/\b(thank you|thanks|thanku|shukriya|dhanyavaad|great|nice|love it|good job|khush|accha laga|bahut accha|happy|cool)\b/i, /धन्यवाद|शुक्रिया|खुश|अच्छा लगा|बढ़िया/],
  },
  {
    emotion: 'curious',
    patterns: [/\b(why|how|what if|explain|tell me about|kya hota|kaise|kyun|batao|samjhao)\b/i, /\?$/, /कैसे|क्यों|बताओ|समझाओ/],
  },
  {
    emotion: 'serious',
    patterns: [/\b(urgent|important|deadline|error|bug|crash|security|report|document|save|execute|open paint|open chrome)\b/i, /ज़रूरी|रिपोर्ट|त्रुटि/],
  },
];

/**
 * Conservative, client-safe estimate of conversational tone.
 * Never diagnoses medical or mental health conditions.
 */
export function detectConversationalEmotion(text: string): EmotionEstimate {
  const cleaned = text.trim();
  if (!cleaned) {
    return {
      emotion: 'neutral',
      confidence: 'estimate',
      suggestedState: 'IDLE',
      label: EMOTION_LABELS.neutral,
    };
  }

  for (const rule of EMOTION_PATTERNS) {
    if (rule.patterns.some((re) => re.test(cleaned))) {
      return {
        emotion: rule.emotion,
        confidence: 'estimate',
        suggestedState: ZEVA_SPEC.emotionToState[rule.emotion] || 'IDLE',
        label: EMOTION_LABELS[rule.emotion],
      };
    }
  }

  return {
    emotion: 'neutral',
    confidence: 'estimate',
    suggestedState: 'IDLE',
    label: EMOTION_LABELS.neutral,
  };
}

export interface WakeMatchResult {
  matched: boolean;
  phrase: string;
  remainderCommand: string;
}

const NORMALIZED_WAKE_REGEXES: Array<{ phrase: string; re: RegExp }> = [
  { phrase: 'Hey ZEVA', re: /(?:^|\s)(?:hey|hay|hi|he)\s+(?:zeva|zeba|jiva|jeeva|jeva|zeeva)(?=$|\s|[,.!?])[,:\s-]*/i },
  { phrase: 'Hello ZEVA', re: /(?:^|\s)(?:hello|hullo)\s+(?:zeva|zeba|jiva|jeeva|jeva|zeeva)(?=$|\s|[,.!?])[,:\s-]*/i },
  { phrase: 'हे ज़ेवा', re: /(?:^|\s)(?:हे|हैलो|हेलो)\s+(?:ज़ेवा|जेवा|जीवा)(?=$|\s|[,.!?])[,:\s।-]*/i },
  { phrase: 'ज़ेवा', re: /^(?:ज़ेवा|जेवा)(?=$|\s|[,.!?])[,:\s।-]*/i },
  { phrase: 'ZEVA', re: /^(?:zeva|zeeva|jeva)(?=$|\s|[,.!?])[,:\s-]*/i },
];

export function matchWakePhrase(transcript: string): WakeMatchResult {
  const text = transcript.trim();
  if (!text) return { matched: false, phrase: '', remainderCommand: '' };

  for (const item of NORMALIZED_WAKE_REGEXES) {
    const match = item.re.exec(text);
    if (match) {
      const end = match.index + match[0].length;
      const remainder = text.slice(end).trim();
      return {
        matched: true,
        phrase: item.phrase,
        remainderCommand: remainder,
      };
    }
  }
  return { matched: false, phrase: '', remainderCommand: '' };
}

export type ControlPhraseAction = 'stop' | 'sleep' | 'wake' | 'cancel' | 'continue' | 'wait' | 'resume';

export function isControlPhrase(text: string): ControlPhraseAction | null {
  const lower = text.trim().toLowerCase().replace(/^(?:hey\s+|hi\s+|hello\s+)?(?:zeva|ज़ेवा|जेवा)[,:\s-]*/i, '').trim();
  if (/^(stop|ruko|ruk jao|chup|chup ho jao|quiet|bas|band karo|रुको|रुक जाओ|बंद करो|चुप हो जाओ|चुप)[.!]?$/.test(lower)) return 'stop';
  if (/^(wait|ek second|ruko ek second|hold on|रुको एक सेकंड|ठहरो)[.!]?$/.test(lower)) return 'wait';
  if (/^(cancel|radd|radd karo|rehne do|छोड़ो|रद्द करो)[.!]?$/.test(lower)) return 'cancel';
  if (/^(sleep|so jao|go to sleep|sleep mode|सो जाओ)[.!]?$/.test(lower)) return 'sleep';
  if (/^(wake up|uth jao|jaago|उठ जाओ|जागो)[.!]?$/.test(lower)) return 'wake';
  if (/^(resume|wapas shuru|phir se shuru|फिर से शुरू)[.!]?$/.test(lower)) return 'resume';
  if (/^(continue|aage|chalo aage|keep going|start|aage badho|आगे बढ़ो|जारी रखो|शुरू करो)[.!]?$/.test(lower)) return 'continue';
  return null;
}

export type ZevaActivityId =
  | 'dance'
  | 'happy_jump'
  | 'spin'
  | 'wave'
  | 'peek'
  | 'funny_face'
  | 'celebrate'
  | 'laugh'
  | 'stretch'
  | 'exercise'
  | 'acrobatic'
  | 'hover_around'
  | 'return_home'
  | 'sleep'
  | 'wake_up';

const ACTIVITY_PATTERNS: Array<{ id: ZevaActivityId; patterns: RegExp[] }> = [
  { id: 'dance', patterns: [/\b(dance|naach|nacho|dance karo|bhangra|party)\b/i, /डांस|नाच/] },
  { id: 'happy_jump', patterns: [/\b(jump|happy jump|uchhalo|koodo|khush hokar)\b/i, /कूदो|उछलो/] },
  { id: 'spin', patterns: [/\b(spin|ghoom jao|gol ghoomo|twirl|chakkar)\b/i, /घूम जाओ|गोल घूमो/] },
  { id: 'wave', patterns: [/\b(wave|say hi|hath hilao|hello bolo)\b/i, /हाथ हिलाओ|बाय करो/] },
  { id: 'peek', patterns: [/\b(peek|peek[- ]a[- ]boo|chhup|jhaanko)\b/i, /झाँको|छुप/] },
  { id: 'funny_face', patterns: [/\b(funny face|kuch funny|funny karo|ajeeb muh|silly face|maze karo|do something funny)\b/i, /फनी|मज़ेदार|मज़ाकिया/] },
  { id: 'celebrate', patterns: [/\b(celebrate|jashn|party time|cheer|yay)\b/i, /जश्न|सेलिब्रेट/] },
  { id: 'laugh', patterns: [/\b(laugh|haso|hans do|hanso|haha karo)\b/i, /हंसो|हँसो/] },
  { id: 'stretch', patterns: [/\b(stretch|angdai|angdaai)\b/i, /अंगड़ाई|स्ट्रेच/] },
  { id: 'exercise', patterns: [/\b(exercise|workout|kasrat|pushup)\b/i, /कसरत|एक्सरसाइज/] },
  { id: 'acrobatic', patterns: [/\b(flip|acrobatic|somersault|stunt|trick)\b/i, /फ्लिप|स्टंट/] },
  { id: 'hover_around', patterns: [/\b(hover around|hawa mein ghoomo|fly around|roam|ghoom aao|ud jao|explore screen)\b/i, /हवा में घूमो|उड़ो/] },
  { id: 'return_home', patterns: [/\b(return home|go home|mere paas aao|come here|come back|apni jagah|center aao)\b/i, /मेरे पास आओ|वापस आओ|घर जाओ/] },
  { id: 'sleep', patterns: [/\b(so jao|go to sleep|take a nap|sleep now|aaram karo)\b/i, /सो जाओ|आराम करो/] },
  { id: 'wake_up', patterns: [/\b(uth jao|wake up|good morning zeva|jaag jao)\b/i, /उठ जाओ|जाग जाओ/] },
];

/**
 * Parse natural Hindi, Hinglish, or English user prompts for user-triggered robot tricks.
 * Returns null if the message is a normal question or desktop command.
 */
export function parseActivityCommand(text: string): ZevaActivityId | null {
  const cleaned = text.trim();
  if (!cleaned || cleaned.length > 80) return null;
  for (const entry of ACTIVITY_PATTERNS) {
    if (entry.patterns.some((re) => re.test(cleaned))) {
      return entry.id;
    }
  }
  return null;
}

const COMPLEX_ACK_BANK: Record<LanguageCode, string[]> = {
  hi: [
    'हाँ, मैं देखती हूँ।',
    'ठीक है, मैं अभी शुरू करती हूँ।',
    'एक सेकंड, मैं समझ रही हूँ।',
  ],
  hinglish: [
    'Haan, main dekhti hoon.',
    'Theek hai, main abhi shuru karti hoon.',
    'Ek second, main samajh rahi hoon.',
  ],
  gu: [
    'હા, હું જોઉં છું.',
    'ઠીક છે, હું હમણાં શરૂ કરું છું.',
    'એક સેકન્ડ, હું સમજી રહી છું.',
  ],
  en: [
    'Sure, let me take a look.',
    'Alright, starting on that now.',
    'One second, thinking it through.',
  ],
};

export function getComplexTaskAck(lang: LanguageCode, seed = 0): string {
  const list = COMPLEX_ACK_BANK[lang] || COMPLEX_ACK_BANK.hinglish;
  return list[Math.abs(seed) % list.length];
}

const GREETING_BANKS: Record<LanguageCode, Record<ZevaPersonalityMode | 'default', string[]>> = {
  hi: {
    default: [
      'नमस्ते! मैं ज़ेवा हूँ। आज मैं आपकी क्या मदद करूँ?',
      'वापस आकर अच्छा लगा! बताइए, आज क्या करना है?',
      'हाय! ज़ेवा तैयार है। कोई सवाल है या कोई टास्क?',
    ],
    friendly: [
      'नमस्ते दोस्त! मैं ज़ेवा हूँ — आज क्या प्लान है?',
      'हाय! सब ठीक चल रहा है? बताइए, आज कैसे मदद करूँ?',
      'अरे वाह, आप आ गए! बताइए ज़ेवा क्या करे आपके लिए?',
    ],
    professional: ['नमस्ते। ज़ेवा तैयार है। कृपया अपना कार्य बताएँ।'],
    creative: ['नमस्ते! चलिए आज कुछ नया और रचनात्मक बनाते हैं।'],
    study: ['नमस्ते! आज कौन-सा टॉपिक साथ में समझें?'],
    coding: ['हाय! कौन-सा कोड लिखना या डीबग करना है आज?'],
    calm: ['नमस्ते। धीरे-धीरे शुरू करते हैं। जो मन में हो बताइए।'],
    playful: ['ओहो! बॉस आ गए! बताइए ज़ेवा आज क्या कमाल दिखाए?'],
    minimal: ['ज़ेवा तैयार है।'],
  },
  hinglish: {
    default: [
      'Hey! Main ZEVA hoon. Batao aaj kya help karoon?',
      'Welcome back! Aaj koi task hai ya bas baat karni hai?',
      'Hi there! ZEVA ready hai — command ya sawaal boliye.',
    ],
    friendly: [
      'Hey! Main ZEVA hoon, aapki AI dost. Batao aaj kya plan hai?',
      'Hello! Kaise ho? Koi kaam karvana hai ya kuch seekhna hai?',
      'Hi! So glad you are here. Boliye, ZEVA kaise help kare?',
    ],
    professional: ['Hello. ZEVA ready hai. Aapka task ya instruction bataiye.'],
    creative: ['Hey! Aaj kuch creative aur cool banate hain. Idea batao!'],
    study: ['Hey! Aaj kaunsa topic step by step samjhein?'],
    coding: ['Ready to code! Kaunsa project ya bug dekhna hai?'],
    calm: ['Hi. Aaram se bataye, main sun rahi hoon.'],
    playful: ['Yo! ZEVA on duty! Batao aaj kya fun ya smart kaam karein?'],
    minimal: ['ZEVA ready.'],
  },
  en: {
    default: [
      'Hi, I am ZEVA. What would you like to do today?',
      'Welcome back! Ready whenever you are.',
      'Hello! Ask a question or give me a task to plan.',
    ],
    friendly: [
      'Hey! I am ZEVA, your digital companion. How is your day going?',
      'Hi there! What are we working on together today?',
      'Good to see you! Tell me what you need and I will help.',
    ],
    professional: ['Hello. ZEVA is ready. Please share your task or question.'],
    creative: ['Hello! Let us brainstorm something memorable today.'],
    study: ['Hi! Which concept should we break down step by step?'],
    coding: ['Ready to build. What are we coding or debugging today?'],
    calm: ['Hello. Take your time — I am here whenever you want to begin.'],
    playful: ['Hey hey! ZEVA is online and caffeinated on neon pixels. What is next?'],
    minimal: ['ZEVA ready.'],
  },
  gu: {
    default: [
      'નમસ્તે! હું ઝેવા છું. આજે હું તમારી શું મદદ કરું?',
      'સ્વાગત છે! બોલો, આજે કયું કામ કરવાનું છે?',
    ],
    friendly: [
      'નમસ્તે! હું ઝેવા છું. આજે કેવો દિવસ છે? શું મદદ કરું?',
      'હેલો! બોલો, આજે સાથે મળીને શું કરીએ?',
    ],
    professional: ['નમસ્તે. ઝેવા તૈયાર છે. તમારું કામ જણાવો.'],
    creative: ['નમસ્તે! આજે કંઈક નવું અને સર્જનાત્મક બનાવીએ.'],
    study: ['નમસ્તે! આજે કયો વિષય સરળતાથી સમજીએ?'],
    coding: ['હેલો! આજે કયો કોડ અથવા બગ ઉકેલવાનો છે?'],
    calm: ['નમસ્તે. શાંતિથી જણાવો, હું સાંભળી રહી છું.'],
    playful: ['હેલો! ઝેવા તૈયાર છે — આજે શું ધમાલ કરીએ?'],
    minimal: ['ઝેવા તૈયાર છે.'],
  },
};

export function getZevaGreeting(
  lang: LanguageCode,
  personality: ZevaPersonalityMode,
  seed = 0
): string {
  const bank = GREETING_BANKS[lang]?.[personality] || GREETING_BANKS[lang]?.default || GREETING_BANKS.en.default;
  const idx = Math.abs(seed) % bank.length;
  return bank[idx];
}

export function getWakeAcknowledgment(lang: LanguageCode): string {
  if (lang === 'hi') return 'जी, मैं सुन रही हूँ!';
  if (lang === 'gu') return 'હા, હું સાંભળી રહી છું!';
  if (lang === 'hinglish') return 'Haanji, main sun rahi hoon!';
  return 'Yes, I am listening!';
}

export function getEmotionLabel(emotion: ZevaEmotion): string {
  return EMOTION_LABELS[emotion] || 'Calm';
}
