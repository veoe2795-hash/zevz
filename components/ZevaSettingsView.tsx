'use client';

import React, { useEffect, useState } from 'react';
import {
  Mic,
  Palette,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Move,
  UserCheck,
  RefreshCw,
} from 'lucide-react';
import { ZevaRobot } from './zeva/ZevaRobot';
import {
  DEFAULT_ZEVA_CONFIG,
  ZEVA_ALL_MOVEMENT_MODES,
  ZEVA_ALL_PERSONALITIES,
  ZEVA_ALL_STATES,
  ZEVA_SPEC,
  type ZevaAccentColorKey,
  type ZevaEyeColorKey,
  type ZevaMemoryItem,
  type ZevaMotionMode,
  type ZevaPersonalityMode,
  type ZevaQualityMode,
  type ZevaRobotConfig,
  type ZevaState,
  type ZevaWakeMode,
} from '@/lib/zeva-spec';
import type { CompanionConfig, CompanionConnectionResult } from '@/lib/agent-types';
import { SettingsView } from './SettingsView';

export interface ZevaSettingsViewProps {
  zevaConfig: ZevaRobotConfig;
  memoryItems: ZevaMemoryItem[];
  companionConfig: CompanionConfig;
  connection: CompanionConnectionResult | null;
  testing: boolean;
  geminiServerConfigured: boolean | null;
  wakeSupported: boolean;
  wakeBrowserNote: string;
  wakePermissionState: 'unknown' | 'granted' | 'denied';
  previewingVoice?: boolean;
  syncingPrefs?: boolean;
  syncMessage?: string;
  onUpdateZeva: (patch: Partial<ZevaRobotConfig>) => void;
  onResetZeva: () => void;
  onSyncPrefsToWindows: () => void;
  onAddMemory: (key: string, value: string) => void;
  onDeleteMemory: (id: string) => void;
  onClearMemory: () => void;
  onUpdateCompanion: (next: CompanionConfig) => void;
  onTestConnection: () => void;
  onUnpair: () => void;
  onClearHistory: () => void;
  onPreviewVoice: () => void;
}

type SettingsTab = 'appearance' | 'movement' | 'voice' | 'personality' | 'privacy';

export function ZevaSettingsView({
  zevaConfig,
  memoryItems,
  companionConfig,
  connection,
  testing,
  geminiServerConfigured,
  wakeSupported,
  wakeBrowserNote,
  wakePermissionState,
  previewingVoice,
  syncingPrefs,
  syncMessage,
  onUpdateZeva,
  onResetZeva,
  onSyncPrefsToWindows,
  onAddMemory,
  onDeleteMemory,
  onClearMemory,
  onUpdateCompanion,
  onTestConnection,
  onUnpair,
  onClearHistory,
  onPreviewVoice,
}: ZevaSettingsViewProps) {
  const [section, setSection] = useState<SettingsTab>('appearance');
  const [previewState, setPreviewState] = useState<ZevaState>('HAPPY');
  const [memKey, setMemKey] = useState('');
  const [memVal, setMemVal] = useState('');
  const [micDevices, setMicDevices] = useState<Array<{ deviceId: string; label: string }>>([]);

  useEffect(() => {
    if (section !== 'voice') return;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return;
    navigator.mediaDevices
      .enumerateDevices()
      .then((list) => {
        const inputs = list
          .filter((d) => d.kind === 'audioinput')
          .map((d, i) => ({
            deviceId: d.deviceId || `mic-${i}`,
            label: d.label || `Microphone ${i + 1}`,
          }));
        setMicDevices(inputs);
      })
      .catch(() => {});
  }, [section]);

  const sections: Array<{ id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'appearance', label: 'Appearance', icon: Palette },
    { id: 'movement', label: 'Movement', icon: Move },
    { id: 'voice', label: 'Voice & Wake', icon: Mic },
    { id: 'personality', label: 'Personality & Memory', icon: Sparkles },
    { id: 'privacy', label: 'Pairing & Privacy', icon: UserCheck },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F1F5FF]">
            ZEVA Robot Settings
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Customize appearance, 20 expressions, screen movement, wake word, personality, memory,
            and Windows companion pairing.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onSyncPrefsToWindows}
            disabled={syncingPrefs}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 hover:bg-cyan-500/30 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            {syncingPrefs ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            Sync to Windows
          </button>
          <button
            type="button"
            onClick={onResetZeva}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-white/15 text-slate-300 hover:text-white whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Robot
          </button>
        </div>
      </div>

      {syncMessage && (
        <div className="rounded-xl border border-cyan-400/30 bg-cyan-950/30 px-4 py-2.5 text-xs text-cyan-200">
          {syncMessage}
        </div>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-2">
        {sections.map((s) => {
          const Icon = s.icon;
          const active = section === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setSection(s.id)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-blue-600/25 border-cyan-400/50 text-white'
                  : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {s.label}
            </button>
          );
        })}
      </div>

      {section !== 'privacy' && (
        <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-6 items-start">
          {/* Live Interactive Robot Preview */}
          <aside className="zeva-glass rounded-2xl p-5 flex flex-col items-center gap-4 lg:sticky lg:top-24">
            <div className="w-full flex items-center justify-between text-xs text-slate-300">
              <span className="font-medium">Live Preview</span>
              <span className="text-cyan-300">{ZEVA_SPEC.states[previewState].label}</span>
            </div>
            <div className="py-2 flex items-center justify-center min-h-[220px]">
              <ZevaRobot
                state={previewState}
                config={zevaConfig}
                sizePx={195}
                applyConfigSize
                onClick={() => setPreviewState((p) => (p === 'WAKE_UP' ? 'HAPPY' : 'WAKE_UP'))}
              />
            </div>
            <div className="w-full space-y-2">
              <span className="block text-[11px] font-medium text-slate-400">
                Test Expression (20 states)
              </span>
              <div className="grid grid-cols-3 gap-1.5 max-h-[190px] overflow-y-auto pr-1">
                {ZEVA_ALL_STATES.map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setPreviewState(st)}
                    className={`px-2 py-1.5 text-[10px] font-medium rounded-lg border truncate cursor-pointer ${
                      previewState === st
                        ? 'bg-cyan-500/25 border-cyan-400 text-cyan-100'
                        : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
                    }`}
                  >
                    {ZEVA_SPEC.states[st].label}
                  </button>
                ))}
              </div>
            </div>
          </aside>

          {/* Active Setting Controls */}
          <div className="zeva-glass rounded-2xl p-6 space-y-6">
            {section === 'appearance' && (
              <>
                <h2 className="text-lg font-semibold text-[#F1F5FF]">Robot Appearance</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="text-slate-200 font-medium">Robot Size</span>
                      <span className="font-mono text-cyan-300 tabular-nums">
                        {Math.round(zevaConfig.size * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.65}
                      max={1.35}
                      step={0.05}
                      value={zevaConfig.size}
                      onChange={(e) => onUpdateZeva({ size: Number(e.target.value) })}
                      className="w-full accent-cyan-400"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="text-slate-200 font-medium">Glow Intensity</span>
                      <span className="font-mono text-cyan-300 tabular-nums">
                        {Math.round(zevaConfig.glowIntensity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.2}
                      max={1}
                      step={0.05}
                      value={zevaConfig.glowIntensity}
                      onChange={(e) => onUpdateZeva({ glowIntensity: Number(e.target.value) })}
                      className="w-full accent-cyan-400"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1.5">
                      <span className="text-slate-200 font-medium">Expression Intensity</span>
                      <span className="font-mono text-cyan-300 tabular-nums">
                        {Math.round(zevaConfig.expressionIntensity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.3}
                      max={1.25}
                      step={0.05}
                      value={zevaConfig.expressionIntensity}
                      onChange={(e) =>
                        onUpdateZeva({ expressionIntensity: Number(e.target.value) })
                      }
                      className="w-full accent-cyan-400"
                    />
                  </div>
                  <div>
                    <label htmlFor="zeva-quality" className="block text-xs font-medium text-slate-200 mb-1.5">
                      Animation Quality
                    </label>
                    <select
                      id="zeva-quality"
                      value={zevaConfig.quality}
                      onChange={(e) =>
                        onUpdateZeva({ quality: e.target.value as ZevaQualityMode })
                      }
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#050B18] border border-white/15 text-[#F1F5FF]"
                    >
                      <option value="high">High (Full Glow &amp; Filters)</option>
                      <option value="balanced">Balanced</option>
                      <option value="low">Low Power (No Blur / Reduced Blink)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-medium text-slate-200 mb-2">Eye Color</span>
                  <div className="flex flex-wrap gap-2">
                    {(Object.keys(ZEVA_SPEC.eyeColorPresets) as ZevaEyeColorKey[]).map((key) => {
                      const preset = ZEVA_SPEC.eyeColorPresets[key];
                      return (
                        <button
                          key={key}
                          type="button"
                          onClick={() => onUpdateZeva({ eyeColor: key })}
                          className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer ${
                            zevaConfig.eyeColor === key
                              ? 'border-cyan-400 bg-white/10 text-white'
                              : 'border-white/10 bg-white/5 text-slate-300'
                          }`}
                        >
                          <span
                            className="w-3 h-3 rounded-full"
                            style={{ backgroundColor: preset.primary }}
                          />
                          {preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-medium text-slate-200 mb-2">Accent Theme</span>
                  <div className="flex flex-wrap gap-2">
                    {(Object.keys(ZEVA_SPEC.accentColorPresets) as ZevaAccentColorKey[]).map(
                      (key) => {
                        const preset = ZEVA_SPEC.accentColorPresets[key];
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => onUpdateZeva({ accentColor: key })}
                            className={`inline-flex items-center gap-2 px-3 py-2 rounded-lg border text-xs cursor-pointer ${
                              zevaConfig.accentColor === key
                                ? 'border-cyan-400 bg-white/10 text-white'
                                : 'border-white/10 bg-white/5 text-slate-300'
                            }`}
                          >
                            <span
                              className="w-4 h-3 rounded-full"
                              style={{
                                background: `linear-gradient(90deg, ${preset.primary}, ${preset.secondary})`,
                              }}
                            />
                            {preset.label}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>

                <div className="space-y-3 border-t border-white/10 pt-4">
                  <label className="flex items-center justify-between gap-4 cursor-pointer">
                    <div>
                      <span className="text-sm font-medium text-slate-100 block">
                        Eye Pointer Tracking
                      </span>
                      <span className="text-xs text-slate-400">
                        Pupils gently follow your mouse cursor when idle or listening.
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={zevaConfig.pointerTracking}
                      onChange={(e) => onUpdateZeva({ pointerTracking: e.target.checked })}
                      className="w-4 h-4 accent-cyan-400"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-4 cursor-pointer">
                    <div>
                      <span className="text-sm font-medium text-slate-100 block">
                        Disable Strong Glow / Flashing
                      </span>
                      <span className="text-xs text-slate-400">
                        Accessibility option that keeps glow calm and steady.
                      </span>
                    </div>
                    <input
                      type="checkbox"
                      checked={zevaConfig.disableFlashing}
                      onChange={(e) => onUpdateZeva({ disableFlashing: e.target.checked })}
                      className="w-4 h-4 accent-cyan-400"
                    />
                  </label>
                </div>
              </>
            )}

            {section === 'movement' && (
              <>
                <h2 className="text-lg font-semibold text-[#F1F5FF]">Movement &amp; Floating Overlay</h2>
                <p className="text-xs text-slate-400">
                  ZEVA&apos;s visual movement is strictly for her robot widget and never moves your
                  OS mouse cursor.
                </p>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {ZEVA_ALL_MOVEMENT_MODES.map((m: ZevaMotionMode) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => onUpdateZeva({ motionMode: m })}
                      className={`p-3 rounded-xl border text-left cursor-pointer ${
                        zevaConfig.motionMode === m
                          ? 'bg-cyan-500/20 border-cyan-400 text-white'
                          : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
                      }`}
                    >
                      <span className="block text-xs font-semibold">
                        {ZEVA_SPEC.movementModes[m].label}
                      </span>
                      <span className="block text-[10px] text-slate-400 mt-0.5 leading-snug">
                        {ZEVA_SPEC.movementModes[m].description}
                      </span>
                    </button>
                  ))}
                </div>

                <div>
                  <div className="flex justify-between text-xs mb-1.5">
                    <span className="text-slate-200 font-medium">Movement Speed</span>
                    <span className="font-mono text-cyan-300 tabular-nums">
                      {zevaConfig.movementSpeed.toFixed(1)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.3}
                    max={1.5}
                    step={0.1}
                    value={zevaConfig.movementSpeed}
                    onChange={(e) => onUpdateZeva({ movementSpeed: Number(e.target.value) })}
                    className="w-full accent-cyan-400"
                  />
                </div>

                <div className="space-y-3 border-t border-white/10 pt-4">
                  {(
                    [
                      ['overlayEnabled', 'Show Floating ZEVA Overlay', 'Draggable companion visible across tabs'],
                      ['hoverEnabled', 'Hover & Breathing Animation', 'Gentle floating bob and head motion'],
                      ['freeMovement', 'Enable Free Movement', 'Slowly roam near home inside safe bounds'],
                      ['boundariesEnabled', 'Keep Inside Screen Bounds', 'Prevent clipping off viewport edges'],
                      ['multiMonitorAware', 'Multi-Monitor Safe Positioning (Windows)', 'Keep desktop overlay on visible monitor'],
                      ['reducedMotion', 'Reduced Motion Mode', 'Disable bobbing and roaming animations'],
                    ] as const
                  ).map(([key, title, desc]) => (
                    <label key={key} className="flex items-center justify-between gap-4 cursor-pointer">
                      <div>
                        <span className="text-sm font-medium text-slate-100 block">{title}</span>
                        <span className="text-xs text-slate-400">{desc}</span>
                      </div>
                      <input
                        type="checkbox"
                        checked={zevaConfig[key]}
                        onChange={(e) => onUpdateZeva({ [key]: e.target.checked })}
                        className="w-4 h-4 accent-cyan-400 shrink-0"
                      />
                    </label>
                  ))}
                </div>
              </>
            )}

            {section === 'voice' && (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-[#F1F5FF]">Voice &amp; Wake Word</h2>
                    <p className="text-xs text-slate-400 mt-1">{wakeBrowserNote}</p>
                  </div>
                  <button
                    type="button"
                    onClick={onPreviewVoice}
                    disabled={previewingVoice}
                    className="px-3.5 py-2 text-xs font-medium rounded-lg bg-blue-600 hover:bg-blue-500 text-white shrink-0 cursor-pointer"
                  >
                    {previewingVoice ? 'Playing…' : 'Preview Voice'}
                  </button>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#050B18] p-4 text-xs text-slate-300 space-y-1.5">
                  <div>
                    Web Wake-Word Support:{' '}
                    <span className={wakeSupported ? 'text-emerald-300' : 'text-amber-300'}>
                      {wakeSupported ? 'Supported (visible tab)' : 'Unavailable in this browser'}
                    </span>
                    {' · '}
                    Mic Permission:{' '}
                    <span className="text-cyan-300 capitalize">{wakePermissionState}</span>
                  </div>
                  <div className="text-slate-400">
                    Supported phrases: {ZEVA_SPEC.wakePhrases.join(' · ')}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="wake-mode" className="block text-xs font-medium text-slate-200 mb-1.5">
                      Wake / Listening Mode
                    </label>
                    <select
                      id="wake-mode"
                      value={zevaConfig.wakeMode}
                      onChange={(e) => onUpdateZeva({ wakeMode: e.target.value as ZevaWakeMode })}
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#050B18] border border-white/15 text-[#F1F5FF]"
                    >
                      <option value="wake_word">Wake Word Only</option>
                      <option value="continuous">Continuous Conversation</option>
                      <option value="push_to_talk">Push to Talk (Default)</option>
                      <option value="manual">Manual Microphone</option>
                      <option value="text_only">Text Only</option>
                      <option value="sleep">Sleep Mode</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="mic-device" className="block text-xs font-medium text-slate-200 mb-1.5">
                      Microphone Input
                    </label>
                    <select
                      id="mic-device"
                      value={zevaConfig.microphoneDeviceId}
                      onChange={(e) => onUpdateZeva({ microphoneDeviceId: e.target.value })}
                      className="w-full px-3 py-2 text-sm rounded-lg bg-[#050B18] border border-white/15 text-[#F1F5FF]"
                    >
                      <option value="default">System Default Microphone</option>
                      {micDevices.map((d) => (
                        <option key={d.deviceId} value={d.deviceId}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-200">Speech Speed</span>
                      <span className="font-mono text-cyan-300 tabular-nums">
                        {zevaConfig.speechRate.toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.75}
                      max={1.35}
                      step={0.05}
                      value={zevaConfig.speechRate}
                      onChange={(e) => onUpdateZeva({ speechRate: Number(e.target.value) })}
                      className="w-full accent-cyan-400"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between text-xs mb-1">
                      <span className="text-slate-200">Assistant Volume</span>
                      <span className="font-mono text-cyan-300 tabular-nums">
                        {Math.round(zevaConfig.speechVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={zevaConfig.speechVolume}
                      onChange={(e) => onUpdateZeva({ speechVolume: Number(e.target.value) })}
                      className="w-full accent-cyan-400"
                    />
                  </div>
                </div>

                <div className="space-y-3 border-t border-white/10 pt-4">
                  <label className="flex items-center justify-between gap-4 cursor-pointer">
                    <span className="text-sm text-slate-200">Wake Activation Chime</span>
                    <input
                      type="checkbox"
                      checked={zevaConfig.activationSound}
                      onChange={(e) => onUpdateZeva({ activationSound: e.target.checked })}
                      className="w-4 h-4 accent-cyan-400"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-4 cursor-pointer">
                    <span className="text-sm text-slate-200">Interruptible Speech (Barge-in)</span>
                    <input
                      type="checkbox"
                      checked={zevaConfig.bargeInEnabled}
                      onChange={(e) => onUpdateZeva({ bargeInEnabled: e.target.checked })}
                      className="w-4 h-4 accent-cyan-400"
                    />
                  </label>
                </div>
              </>
            )}

            {section === 'personality' && (
              <>
                <h2 className="text-lg font-semibold text-[#F1F5FF]">Personality &amp; Consent-Based Memory</h2>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {ZEVA_ALL_PERSONALITIES.map((p: ZevaPersonalityMode) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => onUpdateZeva({ personalityMode: p })}
                      className={`p-3 rounded-xl border text-left cursor-pointer ${
                        zevaConfig.personalityMode === p
                          ? 'bg-purple-500/20 border-purple-400 text-white'
                          : 'bg-white/5 border-white/10 text-slate-300 hover:text-white'
                      }`}
                    >
                      <span className="block text-xs font-semibold">
                        {ZEVA_SPEC.personalityModes[p].label}
                      </span>
                    </button>
                  ))}
                </div>

                <div>
                  <label htmlFor="custom-instr" className="block text-xs font-medium text-slate-200 mb-1.5">
                    Custom Instructions (optional)
                  </label>
                  <textarea
                    id="custom-instr"
                    rows={3}
                    maxLength={600}
                    value={zevaConfig.customInstructions}
                    onChange={(e) => onUpdateZeva({ customInstructions: e.target.value })}
                    placeholder="Example: Prefer Hinglish explanations and call me Ram."
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#050B18] border border-white/15 text-[#F1F5FF]"
                  />
                </div>

                <label className="flex items-center justify-between gap-4 cursor-pointer">
                  <div>
                    <span className="text-sm font-medium text-slate-100 block">
                      Emotion Tone Adaptation
                    </span>
                    <span className="text-xs text-slate-400">
                      Estimates conversational tone to adjust robot expressions gently (never diagnoses health).
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={zevaConfig.emotionAdaptation}
                    onChange={(e) => onUpdateZeva({ emotionAdaptation: e.target.checked })}
                    className="w-4 h-4 accent-cyan-400"
                  />
                </label>

                <div className="border-t border-white/10 pt-5 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-semibold text-[#F1F5FF]">Approved Preference Memory</h3>
                      <p className="text-xs text-slate-400">
                        Only items you explicitly add here are remembered locally and sent with prompts.
                      </p>
                    </div>
                    <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={zevaConfig.memoryEnabled}
                        onChange={(e) => onUpdateZeva({ memoryEnabled: e.target.checked })}
                        className="w-4 h-4 accent-cyan-400"
                      />
                      Enabled
                    </label>
                  </div>

                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!memKey.trim() || !memVal.trim()) return;
                      onAddMemory(memKey.trim(), memVal.trim());
                      setMemKey('');
                      setMemVal('');
                    }}
                    className="flex flex-col sm:flex-row gap-2"
                  >
                    <input
                      type="text"
                      value={memKey}
                      onChange={(e) => setMemKey(e.target.value)}
                      placeholder="Preference (e.g. Name)"
                      className="sm:w-40 px-3 py-2 text-xs rounded-lg bg-[#050B18] border border-white/15 text-white"
                    />
                    <input
                      type="text"
                      value={memVal}
                      onChange={(e) => setMemVal(e.target.value)}
                      placeholder="Value (e.g. Call me Ram)"
                      className="flex-1 px-3 py-2 text-xs rounded-lg bg-[#050B18] border border-white/15 text-white"
                    />
                    <button
                      type="submit"
                      className="px-3.5 py-2 text-xs font-medium rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white shrink-0 cursor-pointer"
                    >
                      Save
                    </button>
                  </form>

                  {memoryItems.length === 0 ? (
                    <p className="text-xs text-slate-500">No saved preference memories yet.</p>
                  ) : (
                    <div className="space-y-1.5">
                      {memoryItems.map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between gap-3 rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-semibold text-cyan-300">{m.key}:</span>{' '}
                            <span className="text-slate-200">{m.value}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => onDeleteMemory(m.id)}
                            className="p-1 text-slate-400 hover:text-rose-300 cursor-pointer"
                            aria-label={`Delete ${m.key}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={onClearMemory}
                        className="text-xs text-rose-300 hover:underline pt-1 cursor-pointer"
                      >
                        Clear all saved memories
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {section === 'privacy' && (
        <SettingsView
          config={companionConfig}
          connection={connection}
          testing={testing}
          geminiServerConfigured={geminiServerConfigured}
          onUpdate={onUpdateCompanion}
          onTestConnection={onTestConnection}
          onUnpair={onUnpair}
          onClearHistory={onClearHistory}
          onPreviewVoice={onPreviewVoice}
          previewingVoice={previewingVoice}
        />
      )}
    </div>
  );
}

export { DEFAULT_ZEVA_CONFIG };
