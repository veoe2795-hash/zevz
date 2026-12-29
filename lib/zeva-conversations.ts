import { ZEVA_CONVERSATIONS_STORAGE_KEY, type ZevaEmotion, type ZevaState } from './zeva-spec';

export interface ZevaMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  emotion?: ZevaEmotion;
  zevaState?: ZevaState;
  imagePreview?: string;
  spoken?: boolean;
  verified?: boolean;
  error?: boolean;
}

export interface ZevaConversation {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ZevaMessage[];
}

const MAX_CONVERSATIONS = 25;
const MAX_MESSAGES_PER_CONV = 80;

export function createConversation(title = 'New Conversation'): ZevaConversation {
  const now = Date.now();
  return {
    id: `conv_${now}_${Math.random().toString(36).slice(2, 7)}`,
    title,
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

export function deriveConversationTitle(firstUserText: string): string {
  const clean = firstUserText.replace(/\s+/g, ' ').trim();
  if (!clean) return 'New Conversation';
  return clean.length > 38 ? `${clean.slice(0, 38)}…` : clean;
}

export function appendMessageToConversation(
  conversations: ZevaConversation[],
  conversationId: string,
  message: ZevaMessage
): ZevaConversation[] {
  return conversations.map((conv) => {
    if (conv.id !== conversationId) return conv;
    const nextMessages = [...conv.messages, message].slice(-MAX_MESSAGES_PER_CONV);
    const shouldRetitle =
      conv.messages.length === 0 && message.role === 'user' && conv.title === 'New Conversation';
    return {
      ...conv,
      title: shouldRetitle ? deriveConversationTitle(message.text) : conv.title,
      updatedAt: message.timestamp || Date.now(),
      messages: nextMessages,
    };
  });
}

export function renameConversation(
  conversations: ZevaConversation[],
  conversationId: string,
  newTitle: string
): ZevaConversation[] {
  const clean = newTitle.trim().slice(0, 60);
  if (!clean) return conversations;
  return conversations.map((c) => (c.id === conversationId ? { ...c, title: clean, updatedAt: Date.now() } : c));
}

export function deleteConversation(
  conversations: ZevaConversation[],
  conversationId: string
): ZevaConversation[] {
  return conversations.filter((c) => c.id !== conversationId);
}

export function loadConversations(): ZevaConversation[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(ZEVA_CONVERSATIONS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_CONVERSATIONS).map((c) => ({
      ...c,
      messages: Array.isArray(c.messages)
        ? c.messages.slice(-MAX_MESSAGES_PER_CONV).map((m: ZevaMessage) => ({
            ...m,
            // Do not persist bulky base64 thumbnails if missing or huge
            imagePreview: m.imagePreview && m.imagePreview.length < 40_000 ? m.imagePreview : undefined,
          }))
        : [],
    }));
  } catch {
    return [];
  }
}

export function saveConversations(conversations: ZevaConversation[]): void {
  if (typeof window === 'undefined') return;
  try {
    const sanitized = conversations.slice(0, MAX_CONVERSATIONS).map((c) => ({
      ...c,
      messages: c.messages.slice(-MAX_MESSAGES_PER_CONV).map((m) => ({
        ...m,
        imagePreview: m.imagePreview && m.imagePreview.length < 40_000 ? m.imagePreview : undefined,
      })),
    }));
    window.localStorage.setItem(ZEVA_CONVERSATIONS_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // ignore storage quota errors
  }
}
