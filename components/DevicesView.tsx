'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  Laptop,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Unplug,
  Ban,
  MessageSquare,
  Activity,
  Radio,
} from 'lucide-react';
import type { CompanionConfig, CompanionConnectionResult } from '@/lib/agent-types';
import type {
  RemoteDevicePublic,
  RemoteSyncSnapshot,
  RemoteTaskRecord,
  SyncedActivityEvent,
  SyncedConversationMessage,
} from '@/lib/remote-relay';

interface DevicesViewProps {
  config: CompanionConfig;
  localConnection: CompanionConnectionResult | null;
  testingLocal: boolean;
  onUpdateConfig: (next: CompanionConfig) => void;
  onTestLocal: () => void;
  onUnpairLocal: () => void;
}

export function DevicesView({
  config,
  localConnection,
  testingLocal,
  onUpdateConfig,
  onTestLocal,
  onUnpairLocal,
}: DevicesViewProps) {
  const [devices, setDevices] = useState<RemoteDevicePublic[]>([]);
  const [tasks, setTasks] = useState<RemoteTaskRecord[]>([]);
  const [conversations, setConversations] = useState<SyncedConversationMessage[]>([]);
  const [events, setEvents] = useState<SyncedActivityEvent[]>([]);
  const [syncMode, setSyncMode] = useState<'connecting' | 'sse_live' | 'polling'>('connecting');
  const [storageMode, setStorageMode] = useState<string>('paired_relay_memory');
  const [pcName, setPcName] = useState('Home Windows PC');
  const [pairing, setPairing] = useState(false);
  const [issuedToken, setIssuedToken] = useState<{ name: string; token: string } | null>(null);
  const [error, setError] = useState('');

  const loadSnapshot = useCallback(async () => {
    try {
      const res = await fetch('/api/remote/sync', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as RemoteSyncSnapshot & {
          ok?: boolean;
          storageMode?: string;
        };
        setDevices(data.devices || []);
        setTasks(data.tasks || []);
        setConversations(data.conversations || []);
        setEvents(data.events || []);
        if (data.storageMode) setStorageMode(data.storageMode);
      }
    } catch {
      // Non-fatal
    }
  }, []);

  useEffect(() => {
    const initial = window.setTimeout(() => {
      void loadSnapshot();
    }, 0);

    let es: EventSource | null = null;
    let pollTimer: number | null = null;
    let pollDelayMs = 8000;
    let disposed = false;

    const schedulePoll = () => {
      if (disposed) return;
      if (pollTimer !== null) window.clearTimeout(pollTimer);
      pollTimer = window.setTimeout(async () => {
        if (disposed) return;
        if (!document.hidden) {
          try {
            const res = await fetch('/api/remote/sync', { cache: 'no-store' });
            if (res.status === 429) {
              pollDelayMs = Math.min(60_000, pollDelayMs * 2);
            } else if (res.ok) {
              pollDelayMs = 8000;
              const data = (await res.json()) as Partial<RemoteSyncSnapshot> & {
                storageMode?: 'paired_relay_memory';
              };
              setDevices(data.devices || []);
              setTasks(data.tasks || []);
              setConversations(data.conversations || []);
              setEvents(data.events || []);
              if (data.storageMode) setStorageMode(data.storageMode);
            } else {
              pollDelayMs = Math.min(30_000, pollDelayMs * 1.5);
            }
          } catch {
            pollDelayMs = Math.min(30_000, pollDelayMs * 1.5);
          }
        }
        schedulePoll();
      }, pollDelayMs);
    };

    const startPolling = () => {
      if (pollTimer !== null) return;
      setSyncMode('polling');
      schedulePoll();
    };

    try {
      es = new EventSource('/api/remote/stream');
      es.addEventListener('snapshot', (ev) => {
        try {
          const snap = JSON.parse((ev as MessageEvent).data) as RemoteSyncSnapshot;
          setDevices(snap.devices || []);
          setTasks(snap.tasks || []);
          setConversations(snap.conversations || []);
          setEvents(snap.events || []);
          setSyncMode('sse_live');
        } catch {
          // ignore malformed event
        }
      });
      es.addEventListener('update', (ev) => {
        try {
          const payload = JSON.parse((ev as MessageEvent).data) as {
            type?: string;
            message?: SyncedConversationMessage;
            event?: SyncedActivityEvent;
          };
          if (payload.type === 'conversation' && payload.message) {
            setConversations((prev) => [payload.message!, ...prev].slice(0, 120));
          } else if (payload.type === 'event' && payload.event) {
            setEvents((prev) => [payload.event!, ...prev].slice(0, 120));
          } else {
            void loadSnapshot();
          }
          setSyncMode('sse_live');
        } catch {
          void loadSnapshot();
        }
      });
      es.onerror = () => {
        if (es) {
          es.close();
          es = null;
        }
        startPolling();
      };
    } catch {
      startPolling();
    }

    return () => {
      disposed = true;
      window.clearTimeout(initial);
      if (es) es.close();
      if (pollTimer !== null) window.clearTimeout(pollTimer);
    };
  }, [loadSnapshot]);

  const handlePairRemote = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setPairing(true);
    try {
      const res = await fetch('/api/remote/devices', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: pcName }),
      });
      const data = (await res.json()) as {
        device?: RemoteDevicePublic;
        deviceToken?: string;
        error?: string;
      };
      if (!res.ok || !data.device || !data.deviceToken) {
        throw new Error(data.error || 'Failed to register remote device.');
      }
      setIssuedToken({ name: data.device.name, token: data.deviceToken });
      onUpdateConfig({ ...config, selectedRemoteDeviceId: data.device.id });
      await loadSnapshot();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Pairing error.');
    } finally {
      setPairing(false);
    }
  };

  const handleRevoke = async (deviceId: string) => {
    setError('');
    const res = await fetch(`/api/remote/devices/${deviceId}`, { method: 'DELETE' });
    if (!res.ok) {
      setError('Failed to revoke device.');
      return;
    }
    if (config.selectedRemoteDeviceId === deviceId) {
      onUpdateConfig({ ...config, selectedRemoteDeviceId: '' });
    }
    await loadSnapshot();
  };

  const handleCancelTask = async (taskId: string) => {
    await fetch(`/api/remote/tasks/${taskId}/cancel`, { method: 'POST' });
    await loadSnapshot();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#182947] pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F1F5FF]">
            Connected Devices &amp; Real-Time Sync
          </h1>
          <p className="mt-1.5 text-sm text-[#8FA3C8]">
            Pair via local-only loopback (<span className="font-mono">127.0.0.1</span>) or
            authenticated outbound-polling Remote Relay. Conversations, progress, errors, and
            outputs synchronize live.
          </p>
        </div>
        <div className="text-right text-xs">
          <div
            className={`inline-flex items-center gap-1.5 font-medium ${
              syncMode === 'sse_live'
                ? 'text-emerald-400'
                : syncMode === 'polling'
                ? 'text-amber-300'
                : 'text-[#8FA3C8]'
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            {syncMode === 'sse_live'
              ? 'SSE Live Stream'
              : syncMode === 'polling'
              ? 'Polling Fallback'
              : 'Connecting...'}
          </div>
          <p className="mt-0.5 text-[11px] text-[#7E94BB]">
            Store: {storageMode === 'paired_relay_memory' ? 'Active Relay Memory' : storageMode}
          </p>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl px-4 py-3 bg-red-950/35 border border-red-700/40 text-sm text-red-200">
          {error}
        </div>
      )}

      {/* Active Mode Switcher */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        <section
          className={`rounded-2xl border p-6 space-y-4 ${
            config.connectionMode === 'local'
              ? 'border-sky-400/70 bg-[#0A1833]'
              : 'border-[#182947] bg-[#081226]'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#F1F5FF]">
                Local-Only Pairing (Same PC)
              </h2>
              <p className="text-xs text-[#8FA3C8] mt-1 font-mono">{config.baseUrl}</p>
            </div>
            <button
              type="button"
              onClick={() => onUpdateConfig({ ...config, connectionMode: 'local' })}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                config.connectionMode === 'local'
                  ? 'bg-[#2563EB] text-white'
                  : 'border border-[#223963] text-[#CFE0FF]'
              }`}
            >
              {config.connectionMode === 'local' ? 'Active Mode' : 'Use Local'}
            </button>
          </div>
          <p className="text-xs text-[#9BB0D6]">
            Status:{' '}
            <span className={localConnection?.authenticated ? 'text-emerald-400' : 'text-amber-300'}>
              {localConnection?.authenticated ? 'Connected & Authenticated' : 'Disconnected'}
            </span>
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onTestLocal}
              disabled={testingLocal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-[#12264B] hover:bg-[#2563EB] text-white cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testingLocal ? 'animate-spin' : ''}`} />
              Reconnect / Test
            </button>
            <button
              type="button"
              onClick={onUnpairLocal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-[#223963] text-[#CFE0FF] hover:text-red-300 cursor-pointer"
            >
              <Unplug className="w-3.5 h-3.5" />
              Unpair
            </button>
          </div>
        </section>

        <section
          className={`rounded-2xl border p-6 space-y-4 ${
            config.connectionMode === 'remote'
              ? 'border-sky-400/70 bg-[#0A1833]'
              : 'border-[#182947] bg-[#081226]'
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#F1F5FF]">
                Authenticated Remote Relay
              </h2>
              <p className="text-xs text-[#8FA3C8] mt-1">
                PC polls &amp; streams outbound via HTTPS Bearer token.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onUpdateConfig({ ...config, connectionMode: 'remote' })}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                config.connectionMode === 'remote'
                  ? 'bg-[#2563EB] text-white'
                  : 'border border-[#223963] text-[#CFE0FF]'
              }`}
            >
              {config.connectionMode === 'remote' ? 'Active Mode' : 'Use Remote'}
            </button>
          </div>
          <form onSubmit={handlePairRemote} className="flex items-center gap-2">
            <input
              type="text"
              value={pcName}
              onChange={(e) => setPcName(e.target.value)}
              placeholder="Device name"
              className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg bg-[#050B18] border border-[#1E335A] text-[#E8EEFC]"
            />
            <button
              type="submit"
              disabled={pairing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Pair PC
            </button>
          </form>
        </section>
      </div>

      {issuedToken && (
        <section className="rounded-xl border border-emerald-700/50 bg-emerald-950/25 p-5 space-y-2">
          <div className="flex items-center gap-2 text-emerald-300 text-sm font-semibold">
            <ShieldCheck className="w-4 h-4" />
            <span>One-Time Remote Device Token for &ldquo;{issuedToken.name}&rdquo;</span>
          </div>
          <p className="text-xs text-[#CFE0FF]">
            Paste this into your Windows Companion app under{' '}
            <strong>Settings &rarr; Remote Task Relay</strong>, along with this website&apos;s HTTPS
            URL. The server stores only a SHA-256 hash.
          </p>
          <div className="flex items-center gap-2">
            <code className="flex-1 px-3 py-2 rounded-lg bg-[#050B18] border border-[#1E335A] text-xs font-mono text-sky-300 break-all">
              {issuedToken.token}
            </code>
            <button
              type="button"
              onClick={() => void navigator.clipboard.writeText(issuedToken.token)}
              className="px-3 py-2 text-xs font-medium rounded-lg bg-[#2563EB] text-white cursor-pointer"
            >
              Copy
            </button>
          </div>
        </section>
      )}

      {/* Paired Devices Table */}
      <section className="rounded-2xl border border-[#182947] bg-[#081226] overflow-hidden">
        <div className="px-5 py-3 border-b border-[#182947] flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#F1F5FF]">Paired Remote PCs ({devices.length})</h2>
          <button
            type="button"
            onClick={() => void loadSnapshot()}
            className="text-xs text-sky-400 hover:underline cursor-pointer"
          >
            Refresh
          </button>
        </div>
        {devices.length === 0 ? (
          <p className="px-5 py-8 text-sm text-[#8FA3C8] text-center">
            No remote PCs paired yet. Click <strong>Pair PC</strong> above to generate a scoped device token.
          </p>
        ) : (
          <ul className="divide-y divide-[#14233F]">
            {devices.map((d) => (
              <li key={d.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <Laptop className={`w-5 h-5 mt-0.5 ${d.online ? 'text-emerald-400' : 'text-[#6E86B0]'}`} />
                  <div>
                    <p className="text-sm font-semibold text-[#F1F5FF]">
                      {d.name}{' '}
                      <span className="font-mono text-[11px] text-[#7E94BB]">{d.id}</span>
                    </p>
                    <p className="text-xs text-[#8FA3C8] mt-0.5">
                      {d.revoked ? 'Revoked' : d.online ? 'Online' : 'Offline'} · State: {d.agentState}
                      {d.activeWindow ? ` · Window: ${d.activeWindow}` : ''}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {!d.revoked && (
                    <button
                      type="button"
                      onClick={() => onUpdateConfig({ ...config, selectedRemoteDeviceId: d.id, connectionMode: 'remote' })}
                      className={`px-3 py-1.5 text-xs rounded-lg cursor-pointer ${
                        config.selectedRemoteDeviceId === d.id
                          ? 'bg-[#2563EB] text-white'
                          : 'border border-[#223963] text-[#CFE0FF]'
                      }`}
                    >
                      {config.selectedRemoteDeviceId === d.id ? 'Selected' : 'Select'}
                    </button>
                  )}
                  {!d.revoked && (
                    <button
                      type="button"
                      onClick={() => void handleRevoke(d.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs rounded-lg border border-red-700/50 text-red-300 hover:bg-red-950/35 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Revoke
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Live Synced Conversations & Activity Stream */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="rounded-2xl border border-[#182947] bg-[#081226] overflow-hidden">
          <div className="px-5 py-3 border-b border-[#182947] flex items-center gap-2">
            <MessageSquare className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-[#F1F5FF]">
              Synced Conversations ({conversations.length})
            </h2>
          </div>
          {conversations.length === 0 ? (
            <p className="px-5 py-6 text-xs text-[#8FA3C8] text-center">
              No companion messages received yet. Once a paired Windows PC sends or receives a
              command, it appears here live.
            </p>
          ) : (
            <ul className="max-h-72 overflow-y-auto divide-y divide-[#14233F]">
              {conversations.map((m) => (
                <li key={m.id} className="px-5 py-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[#7E94BB]">
                    <span className={m.role === 'user' ? 'text-cyan-300 font-medium' : 'text-purple-300 font-medium'}>
                      {m.role === 'user' ? 'You' : m.role === 'assistant' ? 'ZEVA' : 'System'} · {m.deviceName}
                    </span>
                    <span className="tabular-nums">{new Date(m.at).toLocaleTimeString()}</span>
                  </div>
                  <p className="text-[#E8EEFC] leading-relaxed">{m.text}</p>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-2xl border border-[#182947] bg-[#081226] overflow-hidden">
          <div className="px-5 py-3 border-b border-[#182947] flex items-center gap-2">
            <Activity className="w-4 h-4 text-purple-400" />
            <h2 className="text-sm font-semibold text-[#F1F5FF]">
              Live Task Events &amp; Errors ({events.length})
            </h2>
          </div>
          {events.length === 0 ? (
            <p className="px-5 py-6 text-xs text-[#8FA3C8] text-center">
              No live events yet. Computer-use runs, browser workflows, errors, and emergency stops
              stream here in real time.
            </p>
          ) : (
            <ul className="max-h-72 overflow-y-auto divide-y divide-[#14233F]">
              {events.map((ev) => (
                <li key={ev.id} className="px-5 py-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span
                      className={`font-medium ${
                        ev.severity === 'success'
                          ? 'text-emerald-400'
                          : ev.severity === 'error'
                          ? 'text-rose-300'
                          : ev.severity === 'warning'
                          ? 'text-amber-300'
                          : 'text-cyan-300'
                      }`}
                    >
                      {ev.title}
                    </span>
                    <span className="text-[#7E94BB] tabular-nums">
                      {new Date(ev.at).toLocaleTimeString()}
                    </span>
                  </div>
                  {ev.detail && <p className="text-[#B7C7E8] leading-relaxed">{ev.detail}</p>}
                  <p className="text-[10px] text-[#6E86B0]">
                    {ev.deviceName} · {ev.kind}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* Remote Task Queue */}
      {tasks.length > 0 && (
        <section className="rounded-2xl border border-[#182947] bg-[#081226] overflow-hidden">
          <div className="px-5 py-3 border-b border-[#182947]">
            <h2 className="text-sm font-semibold text-[#F1F5FF]">Recent Remote Tasks</h2>
          </div>
          <ul className="divide-y divide-[#14233F]">
            {tasks.map((t) => (
              <li key={t.id} className="px-5 py-3.5 space-y-2 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[#E8EEFC] font-medium truncate">{t.userText}</p>
                    <p className="text-[#8FA3C8] mt-0.5">
                      {t.actionType} · {t.status}
                      {t.resultMessage ? ` — ${t.resultMessage}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {t.resultFileBase64 && t.resultFileMime && t.resultFileName && (
                      <a
                        href={`data:${t.resultFileMime};base64,${t.resultFileBase64}`}
                        download={t.resultFileName}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-sky-500/50 text-sky-300 hover:bg-[#10203E]"
                      >
                        Download {t.resultFileName}
                      </a>
                    )}
                    {(t.status === 'queued' || t.status === 'dispatched' || t.status === 'running') && (
                      <button
                        type="button"
                        onClick={() => void handleCancelTask(t.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#223963] text-amber-300 hover:bg-[#10203E] cursor-pointer"
                      >
                        <Ban className="w-3 h-3" /> Cancel
                      </button>
                    )}
                  </div>
                </div>
                {t.resultFileBase64 &&
                  (t.resultFileMime === 'image/jpeg' || t.resultFileMime === 'image/png' || t.resultFileMime === 'image/webp') && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={`data:${t.resultFileMime};base64,${t.resultFileBase64}`}
                      alt={t.resultFileName || 'Approved screenshot'}
                      className="max-h-56 rounded-lg border border-[#1E335A]"
                    />
                  )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
