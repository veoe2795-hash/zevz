import type { AgentPlanResponse, AllowedApp, AllowedShape } from './agent-types';
import type { ZevaState } from './zeva-spec';

export interface InstantPlanResult extends AgentPlanResponse {
  suggested_zeva_state: ZevaState;
  fastPath: true;
  latencyMs: number;
}

const APP_KEYWORDS: Array<{ app: AllowedApp; labelHi: string; labelEn: string; re: RegExp }> = [
  {
    app: 'paint',
    labelHi: 'MS Paint',
    labelEn: 'MS Paint',
    re: /\b(paint|ms paint|mspaint)\b|पेंट/i,
  },
  {
    app: 'chrome',
    labelHi: 'Google Chrome',
    labelEn: 'Google Chrome',
    re: /\b(chrome|browser|google chrome)\b|क्रोम/i,
  },
  {
    app: 'notepad',
    labelHi: 'Notepad',
    labelEn: 'Notepad',
    re: /\b(notepad)\b|नोटपैड/i,
  },
  {
    app: 'calculator',
    labelHi: 'Calculator',
    labelEn: 'Calculator',
    re: /\b(calculator|calc)\b|कैलकुलेटर/i,
  },
];

const SHAPE_KEYWORDS: Array<{ shape: AllowedShape; labelHi: string; re: RegExp }> = [
  { shape: 'house_scene', labelHi: 'घर का सीन', re: /\b(house scene|ghar ka scene|scenery|ghar|house|home)\b|घर|मकान|ઘર/i },
  { shape: 'tree', labelHi: 'पेड़', re: /\b(tree|ped|paudha)\b|पेड़|વૃક્ષ|ઝાડ/i },
  { shape: 'car', labelHi: 'कार', re: /\b(car|gaadi|gadi)\b|कार|गाड़ी/i },
  { shape: 'flower', labelHi: 'फूल', re: /\b(flower|phool)\b|फूल/i },
  { shape: 'star', labelHi: 'तारा', re: /\b(star|tara)\b|तारा/i },
  { shape: 'circle', labelHi: 'गोला', re: /\b(circle|gola)\b|गोला/i },
  { shape: 'square', labelHi: 'चौकोर', re: /\b(square|chaukora)\b|चौकोर|वर्ग/i },
  { shape: 'line', labelHi: 'लाइन', re: /\b(line|lakir)\b|लाइन|रेखा/i },
];

const OPEN_VERB_RE = /\b(open|kholo|khol do|kholna|start|launch|chalu karo|chala do)\b|खोलो|खोल दो|चालू करो|ખોલો/i;
const DRAW_VERB_RE = /\b(draw|banao|bana do|sketch|paint karo|painting)\b|बनाओ|बना दो|ड्रॉ|દોરો/i;
const SCREEN_RE = /^(?:please\s+)?(?:read|check|see|inspect|look at)\s+(?:my\s+)?screen[.!?]?$|\b(screen dekho|meri screen dekho|screen padho|screen check karo)\b|स्क्रीन देखो|स्क्रीन पर क्या/i;
const VIDEO_RE = /\b(downloads?\s+video|play\s+(?:latest\s+)?video|video\s+chalao|downloaded\s+video)\b|डाउनलोड.*वीडियो|वीडियो चलाओ/i;
const GREETING_RE = /^(?:hi|hii+|hello|hey|namaste|namaskar|pranam|good morning|good afternoon|good evening|kem cho|kaise ho|kya haal hai|kya chal raha hai|hola|नमस्ते|नमस्कार|हैलो|हाय|कैसे हो|क्या हाल है|કેમ છો)[!?.\s]*$/i;

function pickReply(language: string, hi: string, en: string, gu?: string): string {
  if (language === 'gu-IN' && gu) return gu;
  if (language === 'en-US') return en;
  return hi;
}

/**
 * Ultra-fast deterministic router (<1 ms) for unambiguous allowlisted tasks
 * and simple greetings. Returns null for any real question or nuanced prompt
 * so Gemini answers it properly.
 */
export function tryInstantCommandPlan(
  rawText: string,
  language = 'hi-IN'
): InstantPlanResult | null {
  const t0 = Date.now();
  const text = rawText.trim();
  if (!text || text.length > 90) return null;
  // Never short-circuit questions with '?' unless it's a pure greeting like "kaise ho?"
  if (GREETING_RE.test(text)) {
    const isHowAreYou = /kaise ho|kya haal|kya chal|kem cho|कैसे हो|क्या हाल|કેમ છો/i.test(text);
    const replyHi = isHowAreYou
      ? 'मैं बिल्कुल ठीक हूँ! बताइए, क्या मदद करूँ?'
      : 'नमस्ते! मैं तैयार हूँ — बताइए क्या करना है?';
    const replyEn = isHowAreYou
      ? "I'm doing great! What can I help you with?"
      : 'Hi! Ready whenever you are — what do you need?';
    const replyGu = isHowAreYou
      ? 'હું એકદમ મજામાં છું! કહો, શું મદદ કરું?'
      : 'નમસ્તે! હું તૈયાર છું — કહો શું કરવું છે?';
    return {
      action_type: 'answer_question',
      target_app: '',
      draw_shape: '',
      search_query: '',
      response_hi: pickReply(language, replyHi, replyEn, replyGu),
      response_en: replyEn,
      plan_summary: 'Instant greeting reply.',
      sources: [],
      suggested_zeva_state: 'HAPPY',
      fastPath: true,
      latencyMs: Date.now() - t0,
    };
  }

  if (text.includes('?')) return null;

  // Screen reading
  if (SCREEN_RE.test(text)) {
    const replyHi = 'ठीक है, आपकी स्क्रीन देखने के लिए तैयार हूँ। कृपया मंजूरी दें।';
    const replyEn = 'Ready to read your screen. Please approve the single capture.';
    return {
      action_type: 'read_screen',
      target_app: '',
      draw_shape: '',
      search_query: '',
      response_hi: pickReply(language, replyHi, replyEn, 'ઠીક છે, તમારી સ્ક્રીન જોવા તૈયાર છું.'),
      response_en: replyEn,
      plan_summary: 'Read approved screenshot.',
      sources: [],
      suggested_zeva_state: 'WORKING',
      fastPath: true,
      latencyMs: Date.now() - t0,
    };
  }

  // Downloads video
  if (VIDEO_RE.test(text)) {
    const replyHi = 'ठीक है, Downloads का वीडियो खोल रही हूँ।';
    const replyEn = 'Opening your video from Downloads.';
    return {
      action_type: 'open_downloads_video',
      target_app: '',
      draw_shape: '',
      search_query: '',
      response_hi: pickReply(language, replyHi, replyEn, 'ઠીક છે, Downloads માંથી વિડિયો ખોલું છું.'),
      response_en: replyEn,
      plan_summary: 'Open Downloads video.',
      sources: [],
      suggested_zeva_state: 'WORKING',
      fastPath: true,
      latencyMs: Date.now() - t0,
    };
  }

  // Paint drawing
  if (DRAW_VERB_RE.test(text)) {
    const shapeHit = SHAPE_KEYWORDS.find((s) => s.re.test(text));
    const mentionsPaint = /\b(paint|ms paint)\b|पेंट/i.test(text);
    if (shapeHit && (mentionsPaint || text.split(/\s+/).length <= 5)) {
      const replyHi = `ठीक है, Paint में ${shapeHit.labelHi} बना रही हूँ।`;
      const replyEn = `Got it, drawing ${shapeHit.shape.replace('_', ' ')} in Paint.`;
      return {
        action_type: 'paint_draw',
        target_app: 'paint',
        draw_shape: shapeHit.shape,
        search_query: '',
        response_hi: pickReply(language, replyHi, replyEn, `ઠીક છે, Paint માં ${shapeHit.labelHi} દોરું છું.`),
        response_en: replyEn,
        plan_summary: `Draw ${shapeHit.shape} in MS Paint.`,
        sources: [],
        suggested_zeva_state: 'DRAWING',
        fastPath: true,
        latencyMs: Date.now() - t0,
      };
    }
  }

  // Open allowlisted app (short command without extra search/question intent)
  if (OPEN_VERB_RE.test(text) && !/\b(search|dhundo|find|youtube|gmail|and|aur)\b/i.test(text)) {
    const appHit = APP_KEYWORDS.find((a) => a.re.test(text));
    if (appHit && text.split(/\s+/).length <= 5) {
      const replyHi = `ठीक है, ${appHit.labelHi} खोल रही हूँ।`;
      const replyEn = `Opening ${appHit.labelEn}.`;
      return {
        action_type: 'open_app',
        target_app: appHit.app,
        draw_shape: '',
        search_query: '',
        response_hi: pickReply(language, replyHi, replyEn, `ઠીક છે, ${appHit.labelHi} ખોલું છું.`),
        response_en: replyEn,
        plan_summary: `Open ${appHit.labelEn}.`,
        sources: [],
        suggested_zeva_state: 'WORKING',
        fastPath: true,
        latencyMs: Date.now() - t0,
      };
    }
  }

  return null;
}
