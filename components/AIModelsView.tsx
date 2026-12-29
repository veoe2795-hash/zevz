'use client';

import React, { useEffect, useState } from 'react';
import {
  Cpu,
  CheckCircle2,
  XCircle,
  RefreshCw,
  ShieldCheck,
  ArrowRightLeft,
  Save,
  Copy,
  Check,
} from 'lucide-react';
import {
  DEFAULT_TASK_ROUTING,
  type AIProviderId,
  type AIProviderInfo,
  type TaskRoutingPreference,
} from '@/lib/ai-providers';

interface ProviderTestState {
  ok: boolean;
  text: string;
  discoveredModels?: string[];
  latencyMs?: number;
  httpStatus?: number;
}

export function AIModelsView() {
  const [providers, setProviders] = useState<AIProviderInfo[]>([]);
  const [activeModels, setActiveModels] = useState<{
    fastText?: string;
    text: string;
    live: string;
    tts: string;
  } | null>(null);
  const [featureReadiness, setFeatureReadiness] = useState<
    Array<{ id: string; label: string; ready: boolean }>
  >([]);
  const [copiedEnv, setCopiedEnv] = useState<string | null>(null);
  const [routing, setRouting] = useState<TaskRoutingPreference[]>(DEFAULT_TASK_ROUTING);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, ProviderTestState>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/providers', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (!active) return;
        if (data?.ok) {
          setProviders(data.providers || []);
          setActiveModels(data.activeGeminiModels || null);
          if (Array.isArray(data.featureReadiness)) {
            setFeatureReadiness(data.featureReadiness);
          }
          if (Array.isArray(data.routing) && data.routing.length > 0) {
            setRouting(data.routing);
          }
        } else {
          setError('Could not load provider statuses.');
        }
      })
      .catch(() => {
        if (active) setError('Network error while checking provider statuses.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const updateRouteField = (
    task: TaskRoutingPreference['task'],
    field: 'primaryProvider' | 'fallbackProvider' | 'selectedModel',
    value: string
  ) => {
    setSaveMessage(null);
    setRouting((prev) =>
      prev.map((row) =>
        row.task === task
          ? {
              ...row,
              [field]:
                field === 'selectedModel'
                  ? value
                  : (value as AIProviderId | 'none'),
            }
          : row
      )
    );
  };

  const saveRoutingToServer = async () => {
    setSaving(true);
    setSaveMessage(null);
    try {
      const res = await fetch('/api/providers', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ routing }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        routing?: TaskRoutingPreference[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setSaveMessage({ ok: false, text: data.error || 'Could not save routing preferences.' });
        return;
      }
      if (Array.isArray(data.routing)) setRouting(data.routing);
      setSaveMessage({ ok: true, text: 'Task routing saved on server (no API keys stored).' });
    } catch {
      setSaveMessage({ ok: false, text: 'Network error while saving routing preferences.' });
    } finally {
      setSaving(false);
    }
  };

  const testProvider = async (id: AIProviderId) => {
    setTestingId(id);
    try {
      const res = await fetch('/api/providers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ providerId: id }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        latencyMs?: number;
        httpStatus?: number;
        model?: string;
        discoveredModels?: string[];
        error?: string;
      };
      setTestResults((prev) => ({
        ...prev,
        [id]: data.ok
          ? {
              ok: true,
              text: `Verified live (${data.model || 'OK'}) in ${data.latencyMs ?? 0} ms${
                data.httpStatus ? ` · HTTP ${data.httpStatus}` : ''
              }`,
              discoveredModels: data.discoveredModels,
              latencyMs: data.latencyMs,
              httpStatus: data.httpStatus,
            }
          : {
              ok: false,
              text: `${data.error || 'Connection test failed.'}${
                data.httpStatus ? ` (HTTP ${data.httpStatus})` : ''
              }`,
              httpStatus: data.httpStatus,
              latencyMs: data.latencyMs,
            },
      }));
    } catch {
      setTestResults((prev) => ({
        ...prev,
        [id]: { ok: false, text: 'Could not reach server provider test route.' },
      }));
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#182947] pb-4">
        <div>
          <h2 className="text-xl font-semibold text-[#f1f5ff]">AI Models &amp; Providers</h2>
          <p className="mt-1 text-sm text-[#7e94bb]">
            Real live connectivity tests, capability detection, server-synced task routing, and
            explicit fallbacks. No fake statuses and no API keys in frontend code.
          </p>
        </div>
        {activeModels && (
          <div className="text-right text-xs text-[#b7c7e8] tabular-nums">
            <div className="font-medium text-cyan-300">Active Gemini Runtime</div>
            <div>
              {activeModels.fastText ? `${activeModels.fastText} · ` : ''}
              {activeModels.text} · {activeModels.live} · {activeModels.tts}
            </div>
          </div>
        )}
      </div>

      <div className="flex items-start gap-2.5 rounded-xl border border-emerald-400/20 bg-emerald-500/5 px-4 py-3 text-xs text-emerald-100/90">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
        <div className="space-y-1">
          <div>
            <strong>Website Keys (Secure Server Secrets):</strong> Website ke andar API key type karne ka box security ke liye disabled hai. Apni keys{' '}
            <strong>AI Studio → Settings → Secrets</strong> mein neeche diye gaye exact variable names ke saath add karein — backend unhein har feature par automatically apply kar dega.
          </div>
          <div className="text-emerald-200/80">
            <strong>Windows Desktop App:</strong> Desktop companion ke Settings mein aap directly Gemini API key daal sakte hain (Windows Credential Manager mein safely save hoti hai).
          </div>
        </div>
      </div>

      {featureReadiness.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {featureReadiness.map((f) => (
            <div
              key={f.id}
              className="flex items-center justify-between rounded-xl border border-blue-400/15 bg-[#0a1126]/65 px-3.5 py-2.5 text-xs"
            >
              <span className="text-[#dce8ff] font-medium">{f.label}</span>
              <span className={f.ready ? 'text-emerald-400 font-medium' : 'text-amber-300'}>
                {f.ready ? 'Ready' : 'Needs Secret'}
              </span>
            </div>
          ))}
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {/* Provider Cards */}
      <div className="grid gap-3 md:grid-cols-2">
        {loading ? (
          <div className="col-span-2 rounded-xl border border-blue-400/15 bg-[#0a1126]/60 p-6 text-sm text-[#7e94bb]">
            Checking server provider availability...
          </div>
        ) : (
          providers.map((provider) => {
            const caps = Object.entries(provider.capabilities)
              .filter(([, enabled]) => enabled)
              .map(([k]) =>
                k === 'toolCalling'
                  ? 'Tools'
                  : k === 'realtimeVoice'
                  ? 'Live Voice'
                  : k === 'localOffline'
                  ? 'Offline Local'
                  : k.charAt(0).toUpperCase() + k.slice(1)
              );
            const resultForCard = testResults[provider.id];

            return (
              <div
                key={provider.id}
                className="flex flex-col justify-between rounded-2xl border border-blue-400/15 bg-[#0a1126]/75 p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Cpu className="h-4 w-4 shrink-0 text-cyan-400" />
                      <h3 className="text-sm font-semibold text-[#f1f5ff]">{provider.name}</h3>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 whitespace-nowrap text-[11px] font-medium ${
                        resultForCard?.ok
                          ? 'text-emerald-400'
                          : resultForCard && !resultForCard.ok
                          ? 'text-rose-300'
                          : provider.configured
                          ? 'text-amber-300'
                          : 'text-[#7e94bb]'
                      }`}
                    >
                      {resultForCard?.ok || provider.configured ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : (
                        <XCircle className="h-3.5 w-3.5" />
                      )}
                      {resultForCard?.ok
                        ? 'Live Verified'
                        : resultForCard && !resultForCard.ok
                        ? 'Test Failed'
                        : provider.configured
                        ? 'Env Detected'
                        : 'Not Configured'}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-[#7e94bb]">{provider.note}</p>
                  <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-[#b7c7e8]">
                    <div>
                      <span className="text-[#7e94bb]">Secret name: </span>
                      <code className="font-mono text-cyan-200">{provider.envVarName}</code>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(provider.envVarName);
                        setCopiedEnv(provider.envVarName);
                        window.setTimeout(() => setCopiedEnv(null), 1500);
                      }}
                      className="inline-flex shrink-0 items-center gap-1 rounded border border-blue-400/20 bg-[#0f172a] px-2 py-0.5 text-[10px] text-[#cbd5e1] hover:border-cyan-400/40"
                    >
                      {copiedEnv === provider.envVarName ? (
                        <>
                          <Check className="h-3 w-3 text-emerald-400" /> Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" /> Copy
                        </>
                      )}
                    </button>
                  </div>
                  <div className="mt-1 text-[11px] text-[#7e94bb]">
                    Capabilities: <span className="text-[#b7c7e8]">{caps.join(' · ')}</span>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-blue-400/10 pt-3">
                  <span className="truncate font-mono text-[11px] text-[#7e94bb]">
                    {resultForCard?.discoveredModels?.[0] || provider.recommendedModels[0]}
                  </span>
                  <button
                    type="button"
                    onClick={() => void testProvider(provider.id)}
                    disabled={testingId === provider.id}
                    className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-blue-400/20 bg-[#0f172a] px-3 py-1.5 text-[11px] font-medium text-[#e2e8f0] hover:border-cyan-400/40 disabled:opacity-50"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${testingId === provider.id ? 'animate-spin' : ''}`}
                    />
                    Test Live
                  </button>
                </div>

                {resultForCard && (
                  <div className="mt-2 space-y-1">
                    <p
                      className={`text-[11px] ${
                        resultForCard.ok ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {resultForCard.text}
                    </p>
                    {resultForCard.discoveredModels && resultForCard.discoveredModels.length > 0 && (
                      <p className="font-mono text-[10px] text-[#8fa3c8] break-words">
                        Detected models: {resultForCard.discoveredModels.slice(0, 6).join(', ')}
                      </p>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Task-Wise Model Routing Matrix */}
      <div className="rounded-2xl border border-blue-400/15 bg-[#0a1126]/75 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-[#f1f5ff]">
              <ArrowRightLeft className="h-4 w-4 text-purple-400" />
              Task-Wise Model Selection &amp; Fallbacks
            </div>
            <p className="mt-1 text-xs text-[#7e94bb]">
              Choose primary provider, model identifier, and fallback per task. Stored strictly as
              non-secret routing preferences on the server.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void saveRoutingToServer()}
            disabled={saving}
            className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
          >
            {saving ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            {saving ? 'Saving...' : 'Save Routing'}
          </button>
        </div>

        {saveMessage && (
          <p
            className={`mt-2 text-xs ${
              saveMessage.ok ? 'text-emerald-300' : 'text-rose-300'
            }`}
          >
            {saveMessage.text}
          </p>
        )}

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-blue-400/15 text-[11px] uppercase tracking-wider text-[#7e94bb]">
                <th className="py-2 pr-4 font-medium">Task</th>
                <th className="py-2 pr-4 font-medium">Primary</th>
                <th className="py-2 pr-4 font-medium">Model</th>
                <th className="py-2 pr-4 font-medium">Fallback</th>
                <th className="hidden py-2 font-medium xl:table-cell">Purpose</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-blue-400/10">
              {routing.map((row) => (
                <tr key={row.task}>
                  <td className="whitespace-nowrap py-2.5 pr-4 font-medium text-[#f1f5ff]">
                    {row.label}
                  </td>
                  <td className="py-2.5 pr-4">
                    <select
                      aria-label={`${row.label} primary provider`}
                      value={row.primaryProvider}
                      onChange={(e) =>
                        updateRouteField(row.task, 'primaryProvider', e.target.value)
                      }
                      className="rounded-md border border-blue-400/20 bg-[#050b18] px-2 py-1 text-xs text-[#e2e8f0] focus:border-cyan-400 focus:outline-none"
                    >
                      {providers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name.split(' ')[0]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="py-2.5 pr-4">
                    <input
                      type="text"
                      aria-label={`${row.label} model`}
                      value={row.selectedModel || ''}
                      onChange={(e) =>
                        updateRouteField(row.task, 'selectedModel', e.target.value)
                      }
                      placeholder="provider default"
                      className="w-40 rounded-md border border-blue-400/20 bg-[#050b18] px-2 py-1 font-mono text-[11px] text-cyan-200 placeholder:text-[#475569] focus:border-cyan-400 focus:outline-none"
                    />
                  </td>
                  <td className="py-2.5 pr-4">
                    <select
                      aria-label={`${row.label} fallback provider`}
                      value={row.fallbackProvider}
                      onChange={(e) =>
                        updateRouteField(row.task, 'fallbackProvider', e.target.value)
                      }
                      className="rounded-md border border-blue-400/20 bg-[#050b18] px-2 py-1 text-xs text-[#e2e8f0] focus:border-cyan-400 focus:outline-none"
                    >
                      <option value="none">None</option>
                      {providers.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name.split(' ')[0]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="hidden py-2.5 text-[#7e94bb] xl:table-cell">{row.description}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
