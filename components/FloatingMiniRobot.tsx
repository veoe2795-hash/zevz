'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Mic,
  MicOff,
  Minimize2,
  Square,
  Volume2,
  VolumeX,
  X,
  MessageSquare,
} from 'lucide-react';
import type { AgentState } from '@/lib/agent-types';

export interface MiniChatEntry {
  role: 'user' | 'assistant';
  text: string;
}

interface FloatingMiniRobotProps {
  state: AgentState;
  connected: boolean;
  muted: boolean;
  messages: MiniChatEntry[];
  onStartOrToggleMic: () => void;
  onToggleMute: () => void;
  onStop: () => void;
  onExit: () => void;
}

export function FloatingMiniRobot({
  state,
  connected,
  muted,
  messages,
  onStartOrToggleMic,
  onToggleMute,
  onStop,
  onExit,
}: FloatingMiniRobotProps) {
  const [open, setOpen] = useState(false);
  const [blinking, setBlinking] = useState(false);
  const [pos, setPos] = useState({ x: 24, y: 24 }); // offset from bottom-right
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null);

  // Periodic natural eye blink
  useEffect(() => {
    const id = window.setInterval(() => {
      setBlinking(true);
      window.setTimeout(() => setBlinking(false), 150);
    }, 4200);
    return () => window.clearInterval(id);
  }, []);

  const accent =
    state === 'listening'
      ? '#38BDF8'
      : state === 'speaking'
      ? '#34D399'
      : state === 'thinking' || state === 'working'
      ? '#60A5FA'
      : state === 'paused'
      ? '#F59E0B'
      : state === 'stopped'
      ? '#EF4444'
      : '#2563EB';

  const eyeHeight = blinking || state === 'paused' ? 3 : state === 'listening' ? 11 : 9;
  const isSpeaking = state === 'speaking';

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = d.startX - e.clientX;
    const dy = d.startY - e.clientY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) d.moved = true;
    const nextX = Math.max(12, Math.min(window.innerWidth - 92, d.origX + dx));
    const nextY = Math.max(12, Math.min(window.innerHeight - 92, d.origY + dy));
    setPos({ x: nextX, y: nextY });
  };

  const handlePointerUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (d && !d.moved) {
      setOpen((prev) => !prev);
    }
  };

  const stateLabel =
    state === 'listening'
      ? 'Listening'
      : state === 'thinking'
      ? 'Thinking'
      : state === 'speaking'
      ? 'Speaking'
      : state === 'working'
      ? 'Working'
      : state === 'paused'
      ? 'Paused'
      : state === 'stopped'
      ? 'Stopped'
      : 'Ready';

  return (
    <div
      className="fixed z-40 flex items-end gap-3 select-none"
      style={{ right: pos.x, bottom: pos.y }}
    >
      {/* Side Conversation History & Quick Controls Panel */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, x: 16, scale: 0.96 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: 16, scale: 0.96 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            className="w-72 sm:w-80 rounded-2xl border border-[#1E335A] bg-[#081226]/95 backdrop-blur-md shadow-2xl overflow-hidden"
            role="dialog"
            aria-label="Floating Mini Robot assistant panel"
          >
            <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-[#182947]">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: accent }}
                />
                <span className="text-xs font-semibold text-[#F1F5FF] truncate">
                  My AI Agent · {stateLabel}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  title="Minimize"
                  aria-label="Minimize robot panel"
                  className="p-1.5 rounded-md text-[#8FA3C8] hover:text-white hover:bg-[#10203E] cursor-pointer"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onExit}
                  title="Hide Floating Robot"
                  aria-label="Hide floating robot"
                  className="p-1.5 rounded-md text-[#8FA3C8] hover:text-red-300 hover:bg-[#10203E] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="px-3.5 py-3 max-h-48 overflow-y-auto space-y-2 text-xs">
              {messages.length === 0 ? (
                <div className="flex items-start gap-2 text-[#8FA3C8] py-2">
                  <MessageSquare className="w-4 h-4 shrink-0 mt-0.5 text-sky-400" />
                  <p>
                    Namaste! Click the mic button below to speak in Hindi, Hinglish, Gujarati, or
                    English.
                  </p>
                </div>
              ) : (
                messages.slice(-8).map((m, idx) => (
                  <div
                    key={`${idx}-${m.role}`}
                    className={`rounded-lg px-2.5 py-1.5 leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-[#12264B] text-[#E8EEFC] ml-4'
                        : 'bg-[#050B18] border border-[#1A2D52] text-[#CFE0FF] mr-4'
                    }`}
                  >
                    <span className="font-semibold text-[10px] uppercase opacity-70 block mb-0.5">
                      {m.role === 'user' ? 'You' : 'AI'}
                    </span>
                    <p className="break-words line-clamp-3">{m.text}</p>
                  </div>
                ))
              )}
            </div>

            <div className="grid grid-cols-3 gap-1.5 px-3 py-2.5 border-t border-[#182947] bg-[#060E1F]">
              <button
                type="button"
                onClick={onStartOrToggleMic}
                className="inline-flex items-center justify-center gap-1 py-2 text-[11px] font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer"
              >
                {connected && !muted ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                {connected ? (muted ? 'Unmute' : 'Mic On') : 'Start'}
              </button>
              <button
                type="button"
                onClick={onToggleMute}
                className="inline-flex items-center justify-center gap-1 py-2 text-[11px] font-medium rounded-lg border border-[#223963] text-[#CFE0FF] hover:bg-[#10203E] cursor-pointer"
              >
                {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                {muted ? 'Muted' : 'Mute'}
              </button>
              <button
                type="button"
                onClick={onStop}
                className="inline-flex items-center justify-center gap-1 py-2 text-[11px] font-medium rounded-lg bg-[#DC2626] hover:bg-[#B91C1C] text-white cursor-pointer"
              >
                <Square className="w-3 h-3" />
                Stop
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Draggable Circular Animated Mini Robot Head (Pure CSS + Motion) */}
      <motion.button
        type="button"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        animate={{ y: [0, -5, 0] }}
        transition={{ repeat: Infinity, duration: 3.1, ease: 'easeInOut' }}
        aria-label={`Open My AI Agent mini robot (${stateLabel})`}
        title="Drag to move · Click to open assistant & history"
        className="relative w-16 h-16 rounded-full bg-[#081226] border-2 flex flex-col items-center justify-center shadow-2xl cursor-grab active:cursor-grabbing touch-none shrink-0"
        style={{
          borderColor: accent,
          boxShadow: `0 0 22px ${accent}55`,
        }}
      >
        {/* Antenna */}
        <span
          className="absolute -top-2.5 w-0.5 h-2.5 rounded-full"
          style={{ backgroundColor: accent }}
        />
        <span
          className="absolute -top-3.5 w-2 h-2 rounded-full"
          style={{ backgroundColor: accent }}
        />

        {/* Dark Visor */}
        <div className="w-11 h-6 rounded-lg bg-[#020617] border border-[#1E3A8A] flex items-center justify-center gap-2.5">
          {state === 'stopped' ? (
            <>
              <span className="w-2 h-0.5 bg-red-500 rotate-45 rounded-full" />
              <span className="w-2 h-0.5 bg-red-500 -rotate-45 rounded-full" />
            </>
          ) : (
            <>
              <span
                className="w-2 rounded-full transition-all duration-100"
                style={{ height: eyeHeight, backgroundColor: accent }}
              />
              <span
                className="w-2 rounded-full transition-all duration-100"
                style={{ height: eyeHeight, backgroundColor: accent }}
              />
            </>
          )}
        </div>

        {/* Expressive Animated Mouth */}
        <motion.span
          className="mt-1.5 rounded-full"
          animate={
            isSpeaking
              ? { height: [3, 7, 3], width: [12, 16, 12] }
              : { height: 2.5, width: state === 'listening' ? 10 : 14 }
          }
          transition={isSpeaking ? { repeat: Infinity, duration: 0.4 } : { duration: 0.15 }}
          style={{ backgroundColor: isSpeaking ? '#34D399' : accent }}
        />
      </motion.button>
    </div>
  );
}
