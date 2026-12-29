'use client';

import { useMemo } from 'react';
import { ZEVA_SPEC, type ZevaEmotion, type ZevaRobotConfig, type ZevaState, type ZevaVoiceState } from '@/lib/zeva-spec';
import type { AgentState } from '@/lib/agent-types';

export interface ZevaEmotionInputs {
  agentState: AgentState;
  voiceState: ZevaVoiceState;
  isSleeping: boolean;
  isSpeaking: boolean;
  detectedEmotion: ZevaEmotion;
  overrideState: ZevaState | null;
  transientState: ZevaState | null;
  config: ZevaRobotConfig;
}

/**
 * Unifies active voice, task execution, sleep, temporary reactions, and conservative user emotion estimates
 * into a single canonical ZEVA animation state.
 */
export function useZevaEmotionController(inputs: ZevaEmotionInputs): {
  activeState: ZevaState;
  statusLabel: string;
} {
  return useMemo(() => {
    const {
      agentState,
      voiceState,
      isSleeping,
      isSpeaking,
      detectedEmotion,
      overrideState,
      transientState,
      config,
    } = inputs;

    if (overrideState) {
      return {
        activeState: overrideState,
        statusLabel: ZEVA_SPEC.states[overrideState]?.label || 'Ready',
      };
    }

    if (isSleeping) {
      return { activeState: 'SLEEPING', statusLabel: 'Sleeping' };
    }

    if (transientState) {
      return {
        activeState: transientState,
        statusLabel: ZEVA_SPEC.states[transientState]?.label || 'Active',
      };
    }

    if (isSpeaking || agentState === 'speaking' || voiceState === 'SPEAKING') {
      return { activeState: 'SPEAKING', statusLabel: 'Speaking' };
    }

    if (voiceState === 'WAKE_DETECTED') {
      return { activeState: 'WAKE_UP', statusLabel: 'Waking Up' };
    }

    if (agentState === 'listening' || voiceState === 'LISTENING') {
      return { activeState: 'LISTENING', statusLabel: 'Listening' };
    }

    if (agentState === 'thinking' || voiceState === 'PROCESSING') {
      return { activeState: 'THINKING', statusLabel: 'Thinking' };
    }

    if (agentState === 'working') {
      return { activeState: 'WORKING', statusLabel: 'Working' };
    }

    if (agentState === 'connecting') {
      return { activeState: 'WAITING', statusLabel: 'Connecting' };
    }

    if (agentState === 'interrupted') {
      return { activeState: 'SURPRISED', statusLabel: 'Listening' };
    }

    if (voiceState === 'ERROR') {
      return { activeState: 'ERROR', statusLabel: 'Attention' };
    }

    if (config.emotionAdaptation && detectedEmotion !== 'neutral') {
      const mapped = ZEVA_SPEC.emotionToState[detectedEmotion] || 'IDLE';
      return {
        activeState: mapped,
        statusLabel: ZEVA_SPEC.states[mapped]?.label || 'Ready',
      };
    }

    return { activeState: 'IDLE', statusLabel: 'Ready' };
  }, [inputs]);
}
