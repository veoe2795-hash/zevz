'use client';

import Image from 'next/image';
import { motion } from 'motion/react';
import { Bot } from 'lucide-react';
import { useState } from 'react';
import type { AgentState } from '@/lib/agent-types';

interface RobotAvatarProps {
  state: AgentState;
}

const STATE_LABEL: Record<AgentState, string> = {
  offline: 'Offline',
  connecting: 'Connecting',
  idle: 'Ready',
  listening: 'Listening',
  thinking: 'Thinking',
  working: 'Working',
  speaking: 'Speaking',
  interrupted: 'Interrupted',
  paused: 'Paused',
  stopped: 'Emergency Stop',
};

export function RobotAvatar({ state }: RobotAvatarProps) {
  const [imgError, setImgError] = useState(false);

  const ringColor =
    state === 'listening'
      ? 'border-sky-400/80'
      : state === 'speaking'
      ? 'border-emerald-400/75'
      : state === 'thinking'
      ? 'border-blue-400/80'
      : state === 'working'
      ? 'border-cyan-400/80'
      : state === 'paused'
      ? 'border-amber-400/70'
      : state === 'stopped'
      ? 'border-red-500/80'
      : 'border-blue-500/40';

  const glowClass =
    state === 'listening'
      ? 'bg-sky-500/20'
      : state === 'speaking'
      ? 'bg-emerald-500/15'
      : state === 'thinking'
      ? 'bg-blue-500/25'
      : state === 'working'
      ? 'bg-cyan-500/20'
      : state === 'paused'
      ? 'bg-amber-500/15'
      : state === 'stopped'
      ? 'bg-red-600/20'
      : 'bg-blue-600/10';

  return (
    <div className="flex flex-col items-center">
      <div className="relative flex items-center justify-center w-52 h-52 sm:w-60 sm:h-60">
        {/* Soft reactive halo */}
        <motion.div
          aria-hidden="true"
          className={`absolute inset-2 rounded-full blur-2xl ${glowClass}`}
          animate={{
            scale:
              state === 'listening'
                ? [1, 1.12, 1]
                : state === 'speaking'
                ? [1, 1.1, 0.96, 1.12, 1]
                : state === 'thinking'
                ? [0.95, 1.08, 0.95]
                : [1, 1.03, 1],
            opacity: state === 'stopped' ? 0.55 : [0.55, 0.9, 0.55],
          }}
          transition={{
            duration: state === 'listening' ? 1.6 : state === 'speaking' ? 1.1 : 3.4,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
        />

        {/* Outer rotating orbit ring */}
        <motion.div
          aria-hidden="true"
          className={`absolute inset-0 rounded-full border ${ringColor}`}
          animate={{
            rotate: state === 'thinking' ? 360 : 0,
            scale: state === 'listening' ? [1, 1.045, 1] : 1,
          }}
          transition={{
            rotate: { duration: 4, repeat: Infinity, ease: 'linear' },
            scale: { duration: 1.5, repeat: Infinity, ease: 'easeInOut' },
          }}
        />

        {/* Secondary dashed ring */}
        <motion.div
          aria-hidden="true"
          className="absolute inset-2.5 rounded-full border border-dashed border-sky-400/25"
          animate={{ rotate: state === 'stopped' ? 0 : -360 }}
          transition={{ duration: 28, repeat: Infinity, ease: 'linear' }}
        />

        {/* Avatar portrait frame */}
        <motion.div
          className={`relative w-40 h-40 sm:w-48 sm:h-48 rounded-full overflow-hidden border ${ringColor} bg-[#081226] shadow-2xl shadow-blue-950/60`}
          animate={{
            y: state === 'stopped' ? 0 : [0, -3, 0],
          }}
          transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
        >
          {!imgError ? (
            <Image
              src="/images/ai_robot_avatar.jpg"
              alt="My AI Agent futuristic robot avatar"
              fill
              sizes="(max-width: 640px) 160px, 192px"
              priority
              referrerPolicy="no-referrer"
              className={`object-cover transition-all duration-300 ${
                state === 'stopped' ? 'grayscale opacity-70' : ''
              }`}
              onError={() => setImgError(true)}
            />
          ) : (
            <div className="flex items-center justify-center w-full h-full bg-gradient-to-b from-[#0C1D3E] to-[#050B18]">
              <Bot className="w-20 h-20 text-sky-400" strokeWidth={1.5} />
            </div>
          )}

          {/* Subtle speaking visor wave scrim */}
          {(state === 'listening' || state === 'speaking') && (
            <div className="absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#050B18]/90 to-transparent flex items-end justify-center gap-1 pb-3">
              {[0, 1, 2, 3, 4].map((idx) => (
                <motion.span
                  key={idx}
                  className={`w-1 rounded-full ${
                    state === 'listening' ? 'bg-sky-400' : 'bg-emerald-400'
                  }`}
                  animate={{ height: [6, 16 + (idx % 2) * 8, 6] }}
                  transition={{
                    duration: 0.75,
                    repeat: Infinity,
                    delay: idx * 0.1,
                    ease: 'easeInOut',
                  }}
                />
              ))}
            </div>
          )}
        </motion.div>
      </div>

      {/* Explicit accessible text state label (never color alone) */}
      <div className="mt-4 flex items-center gap-2 text-sm text-[#B7C7E8]">
        {state === 'listening' && (
          <span
            className="w-2 h-2 rounded-full bg-sky-400 animate-pulse"
            aria-hidden="true"
          />
        )}
        <span className="font-medium tracking-wide">{STATE_LABEL[state]}</span>
      </div>
    </div>
  );
}
