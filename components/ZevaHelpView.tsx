'use client';

import React from 'react';
import { CheckCircle2, Info, ShieldCheck, AlertTriangle } from 'lucide-react';
import { ZEVA_SPEC } from '@/lib/zeva-spec';

const REAL_VS_LIMITS: Array<{
  feature: string;
  status: 'Real' | 'Browser-Limited' | 'Windows-Only';
  detail: string;
}> = [
  {
    feature: 'Animated ZEVA Robot (20 states, eyes, pupils, blinking, mouth, hands)',
    status: 'Real',
    detail: 'Shared zeva_robot_spec.json drives both SVG web robot and Python desktop canvas.',
  },
  {
    feature: 'Audio-driven mouth lip-sync',
    status: 'Real',
    detail: 'Approximate amplitude-driven movement from actual playback audio level (silent = calm smile).',
  },
  {
    feature: 'Gemini Live Voice Streaming & TTS (Hindi/Hinglish/Gujarati/English)',
    status: 'Real',
    detail: 'Server-side authenticated WebSocket (/api/live-ws) and /api/agent/tts using Kore default.',
  },
  {
    feature: 'Wake Word Detection ("Hey ZEVA", "हे ज़ेवा", etc.)',
    status: 'Browser-Limited',
    detail: 'Uses Web Speech API while tab is visible (Chrome/Edge online). OS always-on wake word requires a local engine on Windows.',
  },
  {
    feature: 'Emotion Tone Understanding',
    status: 'Real',
    detail: 'Conservative heuristic estimate only — gently shifts expressions, never diagnoses health.',
  },
  {
    feature: 'Multi-conversation Chat & Image Analysis',
    status: 'Real',
    detail: 'Persisted locally in browser; image attachments use /api/agent/vision.',
  },
  {
    feature: 'Windows Companion Bridge (127.0.0.1:8765 + Remote Relay)',
    status: 'Real',
    detail: 'Token-authenticated endpoints plus /zeva-prefs sync for non-secret robot preferences.',
  },
  {
    feature: 'MS Paint Drawing, App Launch, Screenshot Read, Tray & Multi-Monitor Overlay',
    status: 'Windows-Only',
    detail: 'Implemented in Python source kit; executes locally on Windows PC after user approval.',
  },
  {
    feature: 'Compiled Windows Setup Installer (.exe)',
    status: 'Windows-Only',
    detail: 'Not generated inside Linux cloud host. Use build_exe.bat + installer.iss or GitHub Actions.',
  },
];

export function ZevaHelpView() {
  return (
    <div className="space-y-6">
      <div className="border-b border-white/10 pb-5">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F1F5FF]">
          Help, Wake-Word Guide &amp; Honesty Report
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Clear instructions for pairing ZEVA, using wake words, and understanding what runs in the
          browser versus on your Windows PC.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="zeva-glass rounded-2xl p-6 space-y-3">
          <div className="flex items-center gap-2 text-cyan-300">
            <Info className="w-5 h-5" />
            <h2 className="text-base font-semibold text-[#F1F5FF]">Wake Word Phrases &amp; Commands</h2>
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            Enable <strong>Wake Word</strong> from the bottom controls or Settings &gt; Voice &amp;
            Wake. Say any phrase while this tab is visible in Chrome or Edge:
          </p>
          <div className="flex flex-wrap gap-2">
            {ZEVA_SPEC.wakePhrases.map((p) => (
              <span
                key={p}
                className="px-2.5 py-1 text-xs rounded-lg bg-white/5 border border-white/10 text-cyan-200"
              >
                {p}
              </span>
            ))}
          </div>
          <ul className="text-xs text-slate-300 space-y-1.5 pt-2 list-disc list-inside">
            <li>&quot;Hey ZEVA, Paint kholo&quot; — requests approval to open Paint.</li>
            <li>&quot;हे ज़ेवा, घर की ड्राइंग बनाओ&quot; — shows exact drawing preview before drawing.</li>
            <li>&quot;Stop&quot; / &quot;Ruko&quot; / &quot;Cancel&quot; — immediately interrupts speech or cancels active plan.</li>
            <li>&quot;Sleep&quot; / &quot;So jao&quot; — puts ZEVA into calm sleeping animation.</li>
          </ul>
        </section>

        <section className="zeva-glass rounded-2xl p-6 space-y-3">
          <div className="flex items-center gap-2 text-emerald-300">
            <ShieldCheck className="w-5 h-5" />
            <h2 className="text-base font-semibold text-[#F1F5FF]">Windows Companion Quick Setup</h2>
          </div>
          <ol className="text-xs text-slate-300 space-y-2 list-decimal list-inside leading-relaxed">
            <li>Open the <strong>Downloads</strong> tab and download the verified Source &amp; Build Kit ZIP.</li>
            <li>Extract on Windows 10/11 and run <span className="font-mono text-cyan-200">start.bat</span>.</li>
            <li>In the desktop wizard, store your Gemini key in Windows Credential Manager (never in the website).</li>
            <li>Copy the Pairing Token from the Windows app and paste it in <strong>Settings &gt; Pairing &amp; Privacy</strong>.</li>
            <li>Click <strong>Test / Reconnect</strong> to verify live connection and enable <strong>Sync to Windows</strong>.</li>
          </ol>
        </section>
      </div>

      <section className="zeva-glass rounded-2xl p-6 space-y-4">
        <h2 className="text-base font-semibold text-[#F1F5FF]">
          Real Features vs Browser &amp; Windows Limitations
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-slate-400">
                <th className="py-2 pr-4 font-medium">Feature</th>
                <th className="py-2 pr-4 font-medium">Scope</th>
                <th className="py-2 font-medium">Honest Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {REAL_VS_LIMITS.map((row) => (
                <tr key={row.feature}>
                  <td className="py-2.5 pr-4 text-slate-100 font-medium">{row.feature}</td>
                  <td className="py-2.5 pr-4 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center gap-1 ${
                        row.status === 'Real'
                          ? 'text-emerald-300'
                          : row.status === 'Browser-Limited'
                            ? 'text-amber-300'
                            : 'text-sky-300'
                      }`}
                    >
                      {row.status === 'Real' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      )}
                      {row.status}
                    </span>
                  </td>
                  <td className="py-2.5 text-slate-300">{row.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
