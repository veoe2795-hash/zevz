'use client';

import React, { useRef, useState } from 'react';
import Markdown from 'react-markdown';
import {
  Check,
  Copy,
  ImagePlus,
  MessageSquarePlus,
  Mic,
  MicOff,
  Pencil,
  RefreshCw,
  Send,
  Square,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { ZevaRobot } from './zeva/ZevaRobot';
import type { ZevaConversation, ZevaMessage } from '@/lib/zeva-conversations';
import type { ZevaRobotConfig, ZevaState } from '@/lib/zeva-spec';
import { getEmotionLabel } from '@/lib/zeva-emotion';

export interface ZevaChatViewProps {
  conversations: ZevaConversation[];
  activeConversationId: string;
  zevaState: ZevaState;
  zevaConfig: ZevaRobotConfig;
  audioLevelRef?: React.MutableRefObject<number>;
  isGenerating: boolean;
  isListening: boolean;
  onSelectConversation: (id: string) => void;
  onNewConversation: () => void;
  onRenameConversation: (id: string, title: string) => void;
  onDeleteConversation: (id: string) => void;
  onSendMessage: (text: string, image?: { base64: string; mimeType: string; preview: string }) => void;
  onStopGeneration: () => void;
  onRegenerateLast: () => void;
  onSpeakMessage: (text: string) => void;
  onToggleVoice: () => void;
}

export function ZevaChatView({
  conversations,
  activeConversationId,
  zevaState,
  zevaConfig,
  audioLevelRef,
  isGenerating,
  isListening,
  onSelectConversation,
  onNewConversation,
  onRenameConversation,
  onDeleteConversation,
  onSendMessage,
  onStopGeneration,
  onRegenerateLast,
  onSpeakMessage,
  onToggleVoice,
}: ZevaChatViewProps) {
  const [input, setInput] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [attachedImage, setAttachedImage] = useState<{
    base64: string;
    mimeType: string;
    preview: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const activeConv = conversations.find((c) => c.id === activeConversationId) || conversations[0];
  const messages: ZevaMessage[] = activeConv?.messages || [];

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      // clipboard unavailable
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) return;
    if (file.size > 4 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const match = /^data:([^;]+);base64,(.+)$/.exec(dataUrl);
      if (match) {
        setAttachedImage({
          mimeType: match[1],
          base64: match[2],
          preview: dataUrl,
        });
      }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text && !attachedImage) return;
    onSendMessage(text || 'Please describe this image.', attachedImage || undefined);
    setInput('');
    setAttachedImage(null);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-5 min-h-[68vh]">
      {/* Left Conversations List */}
      <aside className="zeva-glass rounded-2xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#F1F5FF]">Conversations</h2>
          <button
            type="button"
            onClick={onNewConversation}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-cyan-500/20 text-cyan-200 hover:bg-cyan-500/30 transition-colors cursor-pointer"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            New
          </button>
        </div>

        <div className="flex-1 space-y-1.5 overflow-y-auto max-h-[52vh]">
          {conversations.map((conv) => {
            const isActive = conv.id === activeConv?.id;
            const isEditing = editingId === conv.id;
            return (
              <div
                key={conv.id}
                className={`group rounded-xl border px-3 py-2 transition-colors ${
                  isActive
                    ? 'bg-blue-500/20 border-cyan-400/40 text-white'
                    : 'bg-transparent border-transparent hover:bg-white/5 text-slate-300'
                }`}
              >
                {isEditing ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      onRenameConversation(conv.id, editTitle);
                      setEditingId(null);
                    }}
                    className="flex items-center gap-1"
                  >
                    <input
                      type="text"
                      value={editTitle}
                      onChange={(e) => setEditTitle(e.target.value)}
                      autoFocus
                      className="w-full px-2 py-1 text-xs rounded bg-[#050B18] border border-cyan-400/40 text-white"
                    />
                    <button type="submit" className="p-1 text-emerald-300 cursor-pointer" aria-label="Save name">
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  </form>
                ) : (
                  <div className="flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSelectConversation(conv.id)}
                      className="flex-1 text-left min-w-0 cursor-pointer"
                    >
                      <span className="block text-xs font-medium truncate">{conv.title}</span>
                      <span className="block text-[10px] text-slate-400 tabular-nums mt-0.5">
                        {conv.messages.length} msg
                      </span>
                    </button>
                    <div className="flex items-center gap-0.5 opacity-80 group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(conv.id);
                          setEditTitle(conv.title);
                        }}
                        className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
                        title="Rename"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                      {conversations.length > 1 && (
                        <button
                          type="button"
                          onClick={() => onDeleteConversation(conv.id)}
                          className="p-1 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-300 cursor-pointer"
                          title="Delete"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </aside>

      {/* Main Chat Panel */}
      <section className="zeva-glass rounded-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-4 border-b border-white/10 px-5 py-3.5">
          <div className="flex items-center gap-3 min-w-0">
            <ZevaRobot
              state={zevaState}
              config={zevaConfig}
              audioLevelRef={audioLevelRef}
              sizePx={54}
              interactive={false}
            />
            <div className="min-w-0">
              <h1 className="text-base font-semibold text-[#F1F5FF] truncate">
                {activeConv?.title || 'Chat Assistant'}
              </h1>
              <p className="text-xs text-slate-400">
                ZEVA · {zevaConfig.personalityMode} · Hindi / Hinglish / Gujarati / English
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {messages.some((m) => m.role === 'user') && !isGenerating && (
              <button
                type="button"
                onClick={onRegenerateLast}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-white/15 text-slate-200 hover:bg-white/5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Regenerate
              </button>
            )}
            {isGenerating && (
              <button
                type="button"
                onClick={onStopGeneration}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-rose-500/20 border border-rose-500/40 text-rose-200 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
                Stop
              </button>
            )}
          </div>
        </div>

        {/* Messages Stream */}
        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-4 max-h-[52vh]">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-8 gap-3">
              <ZevaRobot
                state={zevaState}
                config={zevaConfig}
                audioLevelRef={audioLevelRef}
                sizePx={132}
                interactive={false}
              />
              <p className="text-sm font-medium text-[#E8EEFC]">
                Start a natural conversation with ZEVA
              </p>
              <p className="text-xs text-slate-400 max-w-md">
                Ask anything in Hindi, Hinglish, Gujarati, or English. You can also attach an image
                to analyze or press the microphone to talk live.
              </p>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 border ${
                    msg.role === 'user'
                      ? 'bg-blue-600/25 border-blue-400/30 text-[#F1F5FF]'
                      : msg.error
                        ? 'bg-rose-950/35 border-rose-500/40 text-rose-100'
                        : 'bg-[#09132C]/85 border-white/10 text-[#E8EEFC]'
                  }`}
                >
                  {msg.imagePreview && (
                    <div className="mb-2 rounded-lg overflow-hidden border border-white/10 max-w-[220px]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={msg.imagePreview} alt="User attachment" className="w-full h-auto" />
                    </div>
                  )}
                  <div className="prose prose-invert prose-sm max-w-none leading-relaxed break-words">
                    <Markdown>{msg.text}</Markdown>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-4 text-[10px] text-slate-400">
                    <span className="tabular-nums">
                      {new Date(msg.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      {msg.emotion && msg.emotion !== 'neutral'
                        ? ` · Est. tone: ${getEmotionLabel(msg.emotion)}`
                        : ''}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleCopy(msg.id, msg.text)}
                        className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
                        title="Copy"
                      >
                        {copiedId === msg.id ? (
                          <Check className="w-3 h-3 text-emerald-300" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                      {msg.role === 'assistant' && !msg.error && (
                        <button
                          type="button"
                          onClick={() => onSpeakMessage(msg.text)}
                          className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-cyan-300 cursor-pointer"
                          title="Replay voice"
                        >
                          <Volume2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Composer */}
        <form onSubmit={handleSubmit} className="border-t border-white/10 p-4 space-y-2.5">
          {attachedImage && (
            <div className="flex items-center gap-2 rounded-lg bg-white/5 border border-white/10 px-3 py-1.5 w-fit">
              <span className="text-xs text-cyan-200">Image attached (analyzed via vision API)</span>
              <button
                type="button"
                onClick={() => setAttachedImage(null)}
                className="text-slate-400 hover:text-rose-300 cursor-pointer"
                aria-label="Remove attachment"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="p-2.5 rounded-xl border border-white/15 bg-white/5 text-slate-300 hover:text-cyan-300 hover:border-cyan-400/40 shrink-0 cursor-pointer"
              title="Attach image"
            >
              <ImagePlus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onToggleVoice}
              className={`p-2.5 rounded-xl border shrink-0 cursor-pointer transition-colors ${
                isListening
                  ? 'bg-cyan-500/25 border-cyan-400 text-cyan-200'
                  : 'border-white/15 bg-white/5 text-slate-300 hover:text-white'
              }`}
              title={isListening ? 'Stop voice' : 'Start voice'}
            >
              {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask ZEVA anything in Hindi, Hinglish, Gujarati, or English..."
              className="flex-1 min-w-0 px-4 py-2.5 text-sm rounded-xl bg-[#050B18] border border-white/15 text-[#F1F5FF] placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
            />
            <button
              type="submit"
              disabled={isGenerating || (!input.trim() && !attachedImage)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 disabled:opacity-50 text-white shrink-0 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              Send
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
