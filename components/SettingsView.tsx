'use client';

import { useState } from 'react';
import { Eye, EyeOff, RefreshCw, ShieldCheck, PlugZap, Volume2, Unplug, Trash2, BookOpen, Cpu } from 'lucide-react';
import {
  OPEN_SOURCE_LIBRARIES,
  VOICE_OPTIONS,
  VOICE_STYLE_OPTIONS,
  type CompanionConfig,
  type CompanionConnectionResult,
} from '@/lib/agent-types';

interface SettingsViewProps {
  config: CompanionConfig;
  connection: CompanionConnectionResult | null;
  testing: boolean;
  geminiServerConfigured: boolean | null;
  onUpdate: (next: CompanionConfig) => void;
  onTestConnection: () => void;
  onUnpair: () => void;
  onClearHistory: () => void;
  onPreviewVoice: () => void;
  previewingVoice?: boolean;
}

export function SettingsView({
  config,
  connection,
  testing,
  geminiServerConfigured,
  onUpdate,
  onTestConnection,
  onUnpair,
  onClearHistory,
  onPreviewVoice,
  previewingVoice,
}: SettingsViewProps) {
  const [showToken, setShowToken] = useState(false);

  const femaleVoices = VOICE_OPTIONS.filter((v) => v.gender === 'Female');
  const maleVoices = VOICE_OPTIONS.filter((v) => v.gender === 'Male');

  return (
    <div className="space-y-8">
      <div className="border-b border-[#182947] pb-5">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F1F5FF]">
          Voice, Permissions &amp; Pairing Settings
        </h1>
        <p className="mt-1.5 text-sm text-[#8FA3C8]">
          Tune voice personality, microphone sensitivity, silence duration, UI language, desktop
          permissions, and Windows companion pairing.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Voice & Mic Tuning */}
        <section className="rounded-xl border border-[#182947] bg-[#081226] p-6 space-y-6">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold text-[#F1F5FF]">Voice Personality</h2>
              <p className="mt-1 text-sm text-[#8FA3C8]">
                Smooth female default (Kore) plus selectable natural voices.
              </p>
            </div>
            <button
              type="button"
              onClick={onPreviewVoice}
              disabled={previewingVoice}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Volume2 className="w-3.5 h-3.5" />
              {previewingVoice ? 'Playing...' : 'Preview Voice'}
            </button>
          </div>

          <div className="space-y-3">
            <span className="text-xs font-medium text-[#8FA3C8] block">Female Voices</span>
            <div className="grid grid-cols-2 gap-2">
              {femaleVoices.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onUpdate({ ...config, voiceName: v.id })}
                  className={`text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                    config.voiceName === v.id
                      ? 'bg-[#12264B] border-sky-400 text-white'
                      : 'bg-[#050B18] border-[#1A2D52] text-[#CFE0FF] hover:border-[#2C4B85]'
                  }`}
                >
                  <span className="block text-sm font-medium">{v.label}</span>
                  <span className="block text-[11px] text-[#8FA3C8] mt-0.5 truncate">
                    {v.description}
                  </span>
                </button>
              ))}
            </div>

            <span className="text-xs font-medium text-[#8FA3C8] block pt-2">Male Voices</span>
            <div className="grid grid-cols-2 gap-2">
              {maleVoices.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onUpdate({ ...config, voiceName: v.id })}
                  className={`text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                    config.voiceName === v.id
                      ? 'bg-[#12264B] border-sky-400 text-white'
                      : 'bg-[#050B18] border-[#1A2D52] text-[#CFE0FF] hover:border-[#2C4B85]'
                  }`}
                >
                  <span className="block text-sm font-medium">{v.label}</span>
                  <span className="block text-[11px] text-[#8FA3C8] mt-0.5 truncate">
                    {v.description}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 border-t border-[#14233F] pt-5">
            <span className="text-sm font-medium text-[#CFE0FF] block">Voice Style</span>
            <div className="grid grid-cols-3 gap-2">
              {VOICE_STYLE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onUpdate({ ...config, voiceStyle: opt.id })}
                  className={`px-3 py-2.5 rounded-lg border text-center transition-colors cursor-pointer ${
                    config.voiceStyle === opt.id
                      ? 'bg-[#2563EB] border-[#2563EB] text-white font-medium'
                      : 'bg-[#050B18] border-[#1A2D52] text-[#9BB0D6] hover:text-white'
                  }`}
                >
                  <span className="text-sm">{opt.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-[#14233F] pt-5">
            <div>
              <label htmlFor="voice-language" className="block text-sm font-medium text-[#CFE0FF] mb-1.5">
                Spoken Language
              </label>
              <select
                id="voice-language"
                value={config.language}
                onChange={(e) =>
                  onUpdate({ ...config, language: e.target.value as CompanionConfig['language'] })
                }
                className="w-full px-3 py-2.5 text-sm rounded-lg bg-[#050B18] border border-[#1E335A] text-[#E8EEFC]"
              >
                <option value="hi-IN">Hindi &amp; Hinglish (hi-IN)</option>
                <option value="gu-IN">Gujarati (gu-IN)</option>
                <option value="en-IN">English India (en-IN)</option>
                <option value="en-US">English US (en-US)</option>
              </select>
            </div>
            <div>
              <span className="block text-sm font-medium text-[#CFE0FF] mb-1.5">
                Interface Language
              </span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#050B18] border border-[#1E335A]">
                <button
                  type="button"
                  onClick={() => onUpdate({ ...config, uiLanguage: 'en' })}
                  className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    config.uiLanguage === 'en' ? 'bg-[#2563EB] text-white' : 'text-[#8FA3C8]'
                  }`}
                >
                  English
                </button>
                <button
                  type="button"
                  onClick={() => onUpdate({ ...config, uiLanguage: 'hi' })}
                  className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    config.uiLanguage === 'hi' ? 'bg-[#2563EB] text-white' : 'text-[#8FA3C8]'
                  }`}
                >
                  हिंदी
                </button>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <span className="block text-sm font-medium text-[#CFE0FF] mb-1.5">Theme</span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#050B18] border border-[#1E335A]">
                <button
                  type="button"
                  onClick={() => onUpdate({ ...config, theme: 'dark' })}
                  className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    config.theme === 'dark' ? 'bg-[#2563EB] text-white' : 'text-[#8FA3C8]'
                  }`}
                >
                  Dark Navy
                </button>
                <button
                  type="button"
                  onClick={() => onUpdate({ ...config, theme: 'light' })}
                  className={`py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                    config.theme === 'light' ? 'bg-[#2563EB] text-white' : 'text-[#8FA3C8]'
                  }`}
                >
                  Light Mode
                </button>
              </div>
            </div>
            <label className="flex items-center justify-between gap-3 rounded-lg border border-[#1E335A] bg-[#050B18] px-3 py-2 cursor-pointer mt-auto">
              <div>
                <span className="text-xs font-medium text-[#E8EEFC] block">Floating Mini Robot</span>
                <span className="text-[11px] text-[#8FA3C8]">Show draggable overlay</span>
              </div>
              <input
                type="checkbox"
                checked={config.floatingRobotEnabled}
                onChange={(e) => onUpdate({ ...config, floatingRobotEnabled: e.target.checked })}
                className="w-4 h-4 accent-[#2563EB] shrink-0"
              />
            </label>
          </div>

          {/* Microphone Sensitivity & Silence Duration */}
          <div className="space-y-4 border-t border-[#14233F] pt-5">
            <div>
              <div className="flex items-center justify-between text-sm mb-1">
                <label htmlFor="mic-sens" className="font-medium text-[#CFE0FF]">
                  Microphone Sensitivity
                </label>
                <span className="font-mono text-xs text-sky-300 tabular-nums">
                  {config.micSensitivity.toFixed(3)}
                </span>
              </div>
              <input
                id="mic-sens"
                type="range"
                min={0.01}
                max={0.2}
                step={0.005}
                value={config.micSensitivity}
                onChange={(e) => onUpdate({ ...config, micSensitivity: Number(e.target.value) })}
                className="w-full accent-[#2563EB]"
              />
              <p className="text-[11px] text-[#7E94BB] mt-0.5">
                Lower = picks up softer speech. Higher = ignores background fan/room noise.
              </p>
            </div>

            <div>
              <div className="flex items-center justify-between text-sm mb-1">
                <label htmlFor="silence-dur" className="font-medium text-[#CFE0FF]">
                  Silence Duration (Wait before reply)
                </label>
                <span className="font-mono text-xs text-sky-300 tabular-nums">
                  {(config.silenceDurationMs / 1000).toFixed(1)} s
                </span>
              </div>
              <input
                id="silence-dur"
                type="range"
                min={600}
                max={2500}
                step={100}
                value={config.silenceDurationMs}
                onChange={(e) => onUpdate({ ...config, silenceDurationMs: Number(e.target.value) })}
                className="w-full accent-[#2563EB]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => onUpdate({ ...config, answerLength: 'short' })}
                className={`py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                  config.answerLength === 'short'
                    ? 'bg-[#2563EB] border-[#2563EB] text-white'
                    : 'bg-[#050B18] border-[#1A2D52] text-[#8FA3C8]'
                }`}
              >
                Short Replies (Default)
              </button>
              <button
                type="button"
                onClick={() => onUpdate({ ...config, answerLength: 'detailed' })}
                className={`py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                  config.answerLength === 'detailed'
                    ? 'bg-[#2563EB] border-[#2563EB] text-white'
                    : 'bg-[#050B18] border-[#1A2D52] text-[#8FA3C8]'
                }`}
              >
                Detailed Replies
              </button>
            </div>
          </div>

          <div className="space-y-3 border-t border-[#14233F] pt-5">
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <span className="text-sm font-medium text-[#E8EEFC] block">Echo Cancellation</span>
                <span className="text-xs text-[#8FA3C8]">Prevents assistant from hearing its own speaker output.</span>
              </div>
              <input
                type="checkbox"
                checked={config.echoCancellation}
                onChange={(e) => onUpdate({ ...config, echoCancellation: e.target.checked })}
                className="w-5 h-5 accent-[#2563EB] shrink-0"
              />
            </label>
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <span className="text-sm font-medium text-[#E8EEFC] block">Noise Suppression</span>
                <span className="text-xs text-[#8FA3C8]">Filters background room noise cleanly.</span>
              </div>
              <input
                type="checkbox"
                checked={config.noiseSuppression}
                onChange={(e) => onUpdate({ ...config, noiseSuppression: e.target.checked })}
                className="w-5 h-5 accent-[#2563EB] shrink-0"
              />
            </label>
            <label className="flex items-center justify-between gap-4 cursor-pointer">
              <div>
                <span className="text-sm font-medium text-[#E8EEFC] block">Speaker Echo Guard</span>
                <span className="text-xs text-[#8FA3C8]">Raises barge-in threshold while speaking.</span>
              </div>
              <input
                type="checkbox"
                checked={config.echoGuard}
                onChange={(e) => onUpdate({ ...config, echoGuard: e.target.checked })}
                className="w-5 h-5 accent-[#2563EB] shrink-0"
              />
            </label>
          </div>
        </section>

        {/* Right Column: Permissions + Local Pairing + Security */}
        <div className="space-y-6">
          <section className="rounded-xl border border-[#182947] bg-[#081226] p-6 space-y-5">
            <div>
              <h2 className="text-lg font-semibold text-[#F1F5FF]">
                Windows Companion Pairing (Local)
              </h2>
              <p className="mt-1 text-sm text-[#8FA3C8]">
                Connects strictly to <span className="font-mono text-[#CFE0FF]">127.0.0.1</span>. For
                separate PCs over the internet, use the <strong>Devices</strong> tab (Remote Relay).
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label htmlFor="companion-url" className="block text-sm font-medium text-[#CFE0FF] mb-1.5">
                  Local Companion URL
                </label>
                <input
                  id="companion-url"
                  type="text"
                  value={config.baseUrl}
                  onChange={(e) => onUpdate({ ...config, baseUrl: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm font-mono rounded-lg bg-[#050B18] border border-[#1E335A] text-[#E8EEFC]"
                />
              </div>

              <div>
                <label htmlFor="pairing-token" className="block text-sm font-medium text-[#CFE0FF] mb-1.5">
                  Pairing Token (session memory only)
                </label>
                <div className="relative">
                  <input
                    id="pairing-token"
                    type={showToken ? 'text' : 'password'}
                    value={config.pairingToken}
                    onChange={(e) => onUpdate({ ...config, pairingToken: e.target.value })}
                    placeholder="Paste Pairing Token from Windows app"
                    autoComplete="off"
                    className="w-full pl-3.5 pr-11 py-2.5 text-sm font-mono rounded-lg bg-[#050B18] border border-[#1E335A] text-[#E8EEFC]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowToken((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#8FA3C8] hover:text-white cursor-pointer"
                    aria-label={showToken ? 'Hide pairing token' : 'Show pairing token'}
                  >
                    {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onTestConnection}
                  disabled={testing}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white cursor-pointer"
                >
                  {testing ? <RefreshCw className="w-4 h-4 animate-spin" /> : <PlugZap className="w-4 h-4" />}
                  {testing ? 'Testing...' : 'Test / Reconnect'}
                </button>
                <button
                  type="button"
                  onClick={onUnpair}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg border border-[#223963] text-[#CFE0FF] hover:text-red-300 cursor-pointer"
                >
                  <Unplug className="w-4 h-4" />
                  Unpair
                </button>
              </div>

              {connection && (
                <div
                  className={`rounded-lg p-4 border text-sm space-y-1 ${
                    connection.authenticated
                      ? 'bg-emerald-950/30 border-emerald-700/40 text-emerald-200'
                      : 'bg-[#0C1933] border-[#223963] text-[#CFE0FF]'
                  }`}
                >
                  <p className="font-medium">{connection.statusText}</p>
                  {connection.activeWindow && (
                    <p className="text-xs opacity-85">Active window: {connection.activeWindow}</p>
                  )}
                  {connection.hint && <p className="text-xs opacity-90">{connection.hint}</p>}
                </div>
              )}
            </div>
          </section>

          <section className="rounded-xl border border-[#182947] bg-[#081226] p-6 space-y-3">
            <h2 className="text-lg font-semibold text-[#F1F5FF]">Installed Tools &amp; Permissions</h2>
            {(
              [
                ['allowPaintControl', 'Allow MS Paint drawing previews & execution'],
                ['allowDocumentSave', 'Allow saving generated documents to approved PC folder'],
                ['allowDownloadsVideo', 'Allow opening Downloads folder to play videos'],
                ['allowBrowserAssist', 'Allow permission-based form guidance'],
                ['allowScreenRead', 'Allow single screenshot capture & vision explanation (only on approval)'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex items-center justify-between gap-3 cursor-pointer">
                <span className="text-sm text-[#CFE0FF]">{label}</span>
                <input
                  type="checkbox"
                  checked={config.permissions[key]}
                  onChange={(e) =>
                    onUpdate({
                      ...config,
                      permissions: { ...config.permissions, [key]: e.target.checked },
                    })
                  }
                  className="w-5 h-5 accent-[#2563EB] shrink-0"
                />
              </label>
            ))}
            <div className="pt-3 border-t border-[#14233F]">
              <button
                type="button"
                onClick={onClearHistory}
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-red-700/50 text-red-300 hover:bg-red-950/35 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Local Task History
              </button>
            </div>
          </section>

          <section className="rounded-xl border border-[#182947] bg-[#081226] p-6 space-y-3">
            <div className="flex items-center gap-2 text-[#F1F5FF]">
              <Cpu className="w-5 h-5 text-sky-400" />
              <h2 className="text-lg font-semibold">Available AI Models</h2>
            </div>
            <ul className="space-y-1.5 text-xs text-[#9BB0D6]">
              <li className="flex items-center justify-between gap-3">
                <span className="text-[#E8EEFC]">Text, Search, Vision &amp; Docs</span>
                <span className="font-mono text-sky-300">gemini-helium</span>
              </li>
              <li className="flex items-center justify-between gap-3">
                <span className="text-[#E8EEFC]">Real-Time Live Voice</span>
                <span className="font-mono text-sky-300">gemini-4-live</span>
              </li>
              <li className="flex items-center justify-between gap-3">
                <span className="text-[#E8EEFC]">Spoken Voice Replies (TTS)</span>
                <span className="font-mono text-sky-300">gemini-3.8-flash-lite-tts</span>
              </li>
            </ul>
            <p className="text-xs text-[#8FA3C8] leading-relaxed pt-1">
              Heavy usage of Gemini API models may require a paid Gemini billing tier. Safe offline
              command fallback activates automatically if models are temporarily unavailable.
            </p>
          </section>

          <section className="rounded-xl border border-[#182947] bg-[#081226] p-6 space-y-3">
            <div className="flex items-center gap-2 text-[#F1F5FF]">
              <ShieldCheck className="w-5 h-5 text-sky-400" />
              <h2 className="text-lg font-semibold">API Key &amp; Model Safety</h2>
            </div>
            <p className="text-sm text-[#9BB0D6] leading-relaxed">
              This website keeps <span className="font-mono text-[#E8EEFC]">GEMINI_API_KEY</span>{' '}
              strictly server-side inside AI Studio&apos;s <strong>Settings &gt; Secrets</strong>.
              Optional model overrides (<span className="font-mono">GEMINI_TEXT_MODEL</span>,{' '}
              <span className="font-mono">GEMINI_LIVE_MODEL</span>,{' '}
              <span className="font-mono">GEMINI_TTS_MODEL</span>) are validated against an
              allowlist.
            </p>
            {geminiServerConfigured !== null && (
              <p className="text-xs text-[#8FA3C8]">
                Server key:{' '}
                <span className={geminiServerConfigured ? 'text-emerald-400' : 'text-amber-400'}>
                  {geminiServerConfigured ? 'Configured' : 'Missing in Settings > Secrets'}
                </span>
              </p>
            )}
          </section>
        </div>
      </div>

      {/* Open-Source Libraries & Licenses */}
      <section className="rounded-xl border border-[#182947] bg-[#081226] p-6 space-y-4">
        <div className="flex items-center gap-2 text-[#F1F5FF]">
          <BookOpen className="w-5 h-5 text-sky-400" />
          <h2 className="text-lg font-semibold">Open-Source Libraries &amp; Licenses</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-[#182947] text-[#8FA3C8]">
                <th className="py-2 pr-4 font-medium">Library</th>
                <th className="py-2 pr-4 font-medium">Layer</th>
                <th className="py-2 pr-4 font-medium">License</th>
                <th className="py-2 font-medium">Purpose</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#14233F]">
              {OPEN_SOURCE_LIBRARIES.map((lib) => (
                <tr key={lib.name}>
                  <td className="py-2.5 pr-4 font-medium text-[#E8EEFC] whitespace-nowrap">{lib.name}</td>
                  <td className="py-2.5 pr-4 text-[#8FA3C8] whitespace-nowrap">{lib.layer}</td>
                  <td className="py-2.5 pr-4 font-mono text-sky-300 whitespace-nowrap">{lib.license}</td>
                  <td className="py-2.5 text-[#9BB0D6]">{lib.purpose}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
