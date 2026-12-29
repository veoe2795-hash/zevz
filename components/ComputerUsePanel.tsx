'use client';

import { useState } from 'react';
import {
  CheckCircle2,
  Eye,
  OctagonAlert,
  Pause,
  Play,
  ShieldAlert,
  Sparkles,
  Square,
  XCircle,
} from 'lucide-react';
import type { CompanionConfig } from '@/lib/agent-types';
import {
  controlCompanionComputerUse,
  fetchCompanionCapabilities,
  inspectCompanionScreen,
  runCompanionComputerUse,
  sendCompanionEmergencyStop,
  triggerCompanionRobotActivity,
  type CompanionCapabilities,
  type CompanionComputerUseResult,
  type CompanionInspectResult,
  type ComputerUseApp,
} from '@/lib/companion-client';

interface VisionPlanResponse {
  ok?: boolean;
  app_detected?: string;
  summary?: string;
  visible_controls?: string[];
  plan_steps?: Array<{ title: string; method: string; detail: string }>;
  safety_warnings?: string[];
  verification_hint?: string;
  error?: string;
}

const APP_OPTIONS: Array<{ id: ComputerUseApp; label: string; sampleGoal: string }> = [
  { id: 'paint', label: 'Paint', sampleGoal: 'Open Paint and draw a house scene' },
  { id: 'excel', label: 'Excel', sampleGoal: 'Create an expenses spreadsheet with Item, Qty, Price, Total' },
  { id: 'powerpoint', label: 'PowerPoint', sampleGoal: 'Create a 2-slide overview deck for ZEVA' },
  { id: 'word', label: 'Word', sampleGoal: 'Create a formatted project summary document' },
  { id: 'chrome', label: 'Chrome', sampleGoal: 'Open Google Search for latest AI agent news' },
];

const ROBOT_ACTIVITIES: Array<{ id: string; label: string }> = [
  { id: 'dance', label: 'Dance' },
  { id: 'spin', label: 'Spin' },
  { id: 'wave', label: 'Wave' },
  { id: 'funny_face', label: 'Funny Face' },
  { id: 'celebrate', label: 'Celebrate' },
  { id: 'sleep', label: 'Sleep' },
  { id: 'wake_up', label: 'Wake' },
];

interface ComputerUsePanelProps {
  config: CompanionConfig;
  language?: string;
}

export function ComputerUsePanel({ config, language = 'hi-IN' }: ComputerUsePanelProps) {
  const [appId, setAppId] = useState<ComputerUseApp>('paint');
  const [goal, setGoal] = useState<string>(APP_OPTIONS[0].sampleGoal);
  const [filename, setFilename] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [docContent, setDocContent] = useState('');

  const [capabilities, setCapabilities] = useState<CompanionCapabilities | null>(null);
  const [inspectData, setInspectData] = useState<CompanionInspectResult | null>(null);
  const [visionPlan, setVisionPlan] = useState<VisionPlanResponse | null>(null);
  const [runResult, setRunResult] = useState<CompanionComputerUseResult | null>(null);

  const [busyInspect, setBusyInspect] = useState(false);
  const [busyPlan, setBusyPlan] = useState(false);
  const [busyRun, setBusyRun] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [robotMsg, setRobotMsg] = useState<string | null>(null);

  const handleSelectApp = (next: ComputerUseApp) => {
    setAppId(next);
    const meta = APP_OPTIONS.find((a) => a.id === next);
    if (meta) setGoal(meta.sampleGoal);
    setVisionPlan(null);
    setRunResult(null);
  };

  const handleInspect = async () => {
    setBusyInspect(true);
    setStatusMsg(null);
    try {
      const [capRes, insRes] = await Promise.all([
        fetchCompanionCapabilities(config.baseUrl, config.pairingToken),
        inspectCompanionScreen(config.baseUrl, config.pairingToken, goal, true),
      ]);
      if (capRes.ok && capRes.capabilities) {
        setCapabilities(capRes.capabilities);
      }
      setInspectData(insRes);
      if (!insRes.ok) {
        setStatusMsg(insRes.error || 'Could not inspect local Windows screen.');
      } else {
        setStatusMsg(
          `Inspected active window "${insRes.active_window || 'Unknown'}" · ${insRes.semantic_controls?.length ?? 0} UIA controls detected.`
        );
      }
    } finally {
      setBusyInspect(false);
    }
  };

  const handleCreatePlan = async () => {
    if (!goal.trim()) {
      setStatusMsg('Enter a task goal first.');
      return;
    }
    setBusyPlan(true);
    setStatusMsg(null);
    setVisionPlan(null);
    try {
      const res = await fetch('/api/agent/computer-use', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'plan',
          app: appId,
          goal: goal.trim(),
          language,
          activeWindow: inspectData?.active_window,
          imageBase64: inspectData?.screenshot_base64 || undefined,
          mimeType: inspectData?.screenshot_mime || undefined,
          semanticControls: inspectData?.semantic_controls || [],
          ocrText: inspectData?.ocr_text || '',
        }),
      });
      const data = (await res.json()) as VisionPlanResponse;
      if (!res.ok || !data.ok) {
        setStatusMsg(data.error || `Vision planner returned HTTP ${res.status}.`);
        return;
      }
      setVisionPlan(data);
      setStatusMsg('Plan ready. Review steps below, then click Approve & Run.');
    } catch {
      setStatusMsg('Could not reach Gemini Vision planning endpoint.');
    } finally {
      setBusyPlan(false);
    }
  };

  const handleApproveAndRun = async () => {
    if (!goal.trim()) {
      setStatusMsg('Enter a task goal first.');
      return;
    }
    setBusyRun(true);
    setRunResult(null);
    setStatusMsg('Waiting for approval & execution on Windows Companion...');
    try {
      const params: Record<string, unknown> = {};
      if (appId === 'paint') {
        const lower = goal.toLowerCase();
        params.shape = lower.includes('car')
          ? 'car'
          : lower.includes('tree')
          ? 'tree'
          : lower.includes('star')
          ? 'star'
          : lower.includes('flower')
          ? 'flower'
          : 'house_scene';
      } else if (appId === 'chrome') {
        if (targetUrl.trim()) params.url = targetUrl.trim();
        else params.query = goal.trim();
      } else if (appId === 'excel') {
        if (filename.trim()) params.filename = filename.trim();
        params.headers = ['Item', 'Qty', 'Price', 'Total'];
        params.rows = [
          ['Notebook', 2, 120, 240],
          ['Pen Pack', 1, 80, 80],
        ];
      } else if (appId === 'powerpoint') {
        if (filename.trim()) params.filename = filename.trim();
        params.title = goal.trim().slice(0, 60);
      } else if (appId === 'word') {
        if (filename.trim()) params.filename = filename.trim();
        params.title = goal.trim().slice(0, 60);
        if (docContent.trim()) params.content = docContent.trim();
      }

      const res = await runCompanionComputerUse(config.baseUrl, config.pairingToken, {
        app: appId,
        goal: goal.trim(),
        params,
      });
      setRunResult(res);
      setStatusMsg(res.message);
    } finally {
      setBusyRun(false);
    }
  };

  const handleControl = async (cmd: 'pause' | 'resume' | 'cancel' | 'stop') => {
    if (cmd === 'stop') {
      const r = await sendCompanionEmergencyStop(config.baseUrl, config.pairingToken);
      setStatusMsg(r.message);
      return;
    }
    const r = await controlCompanionComputerUse(config.baseUrl, config.pairingToken, cmd);
    setStatusMsg(r.ok ? `Sent ${cmd} command to companion.` : r.error || 'Companion offline.');
  };

  const handleRobotActivity = async (activityId: string) => {
    const r = await triggerCompanionRobotActivity(config.baseUrl, config.pairingToken, activityId);
    setRobotMsg(r.message);
  };

  return (
    <div className="space-y-4">
      <div className="zeva-glass rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">
              Permission-Based Computer-Use Agent
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Inspect screen → Create Gemini Vision plan → Approve &amp; execute → Verify actual result.
            </p>
          </div>
          {capabilities && (
            <div className="flex flex-wrap gap-1.5 text-[11px] font-mono">
              <span className="px-2 py-0.5 rounded-lg bg-white/5 border border-white/10 text-slate-300">
                UIA: {capabilities.semantic_uia_available ? 'on' : 'off'}
              </span>
              <span className="px-2 py-0.5 rounded-lg bg-white/5 border border-white/10 text-slate-300">
                OCR: {capabilities.ocr_available ? 'on' : 'off'}
              </span>
              <span className="px-2 py-0.5 rounded-lg bg-white/5 border border-white/10 text-slate-300">
                Playwright: {capabilities.browser_automation_available ? 'on' : 'off'}
              </span>
            </div>
          )}
        </div>

        {/* App selector */}
        <div className="flex flex-wrap gap-2">
          {APP_OPTIONS.map((opt) => {
            const active = opt.id === appId;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleSelectApp(opt.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                  active
                    ? 'bg-cyan-500/20 border-cyan-400/60 text-cyan-200'
                    : 'bg-white/5 border-white/10 text-slate-300 hover:border-white/25'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {/* Goal & optional params */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="md:col-span-2">
            <label className="block text-[11px] text-slate-400 mb-1">Task Goal</label>
            <input
              type="text"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder="Describe what ZEVA should do safely..."
              className="w-full rounded-xl bg-slate-950/70 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/60"
            />
          </div>

          {appId === 'chrome' && (
            <div className="md:col-span-2">
              <label className="block text-[11px] text-slate-400 mb-1">
                Optional HTTPS URL (leave blank to search Google)
              </label>
              <input
                type="text"
                value={targetUrl}
                onChange={(e) => setTargetUrl(e.target.value)}
                placeholder="https://example.com"
                className="w-full rounded-xl bg-slate-950/70 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/60"
              />
            </div>
          )}

          {(appId === 'excel' || appId === 'powerpoint' || appId === 'word') && (
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                Optional Filename (saved inside approved folder)
              </label>
              <input
                type="text"
                value={filename}
                onChange={(e) => setFilename(e.target.value)}
                placeholder={
                  appId === 'excel'
                    ? 'expenses.xlsx'
                    : appId === 'powerpoint'
                    ? 'zeva_deck.pptx'
                    : 'summary.docx'
                }
                className="w-full rounded-xl bg-slate-950/70 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/60"
              />
            </div>
          )}

          {appId === 'word' && (
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Optional Document Text</label>
              <input
                type="text"
                value={docContent}
                onChange={(e) => setDocContent(e.target.value)}
                placeholder="Short summary paragraphs..."
                className="w-full rounded-xl bg-slate-950/70 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400/60"
              />
            </div>
          )}
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleInspect()}
            disabled={busyInspect}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-white/5 border border-white/15 text-slate-200 hover:border-cyan-400/50 cursor-pointer disabled:opacity-50"
          >
            <Eye className="w-3.5 h-3.5 text-cyan-300" />
            {busyInspect ? 'Inspecting…' : 'Inspect Screen'}
          </button>

          <button
            type="button"
            onClick={() => void handleCreatePlan()}
            disabled={busyPlan}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-blue-600/25 border border-blue-400/40 text-blue-100 hover:bg-blue-600/35 cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5 text-cyan-300" />
            {busyPlan ? 'Planning…' : 'Create Plan (Gemini Vision)'}
          </button>

          <button
            type="button"
            onClick={() => void handleApproveAndRun()}
            disabled={busyRun}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-cyan-500 text-slate-950 hover:bg-cyan-400 cursor-pointer disabled:opacity-50"
          >
            <Play className="w-3.5 h-3.5" />
            {busyRun ? 'Running…' : 'Approve & Run'}
          </button>

          <div className="flex items-center gap-1 ml-auto">
            <button
              type="button"
              onClick={() => void handleControl('pause')}
              title="Pause"
              className="p-2 rounded-lg bg-white/5 border border-white/10 text-slate-200 hover:border-amber-400/50 cursor-pointer"
            >
              <Pause className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void handleControl('resume')}
              title="Resume"
              className="p-2 rounded-lg bg-white/5 border border-white/10 text-slate-200 hover:border-emerald-400/50 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void handleControl('cancel')}
              title="Cancel"
              className="p-2 rounded-lg bg-white/5 border border-white/10 text-slate-200 hover:border-rose-400/50 cursor-pointer"
            >
              <Square className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void handleControl('stop')}
              title="Emergency Stop"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-rose-600/80 text-white text-xs font-semibold hover:bg-rose-500 cursor-pointer"
            >
              <OctagonAlert className="w-3.5 h-3.5" />
              Stop
            </button>
          </div>
        </div>

        {statusMsg && (
          <p className="text-xs text-slate-300 bg-slate-950/60 border border-white/10 rounded-xl px-3 py-2">
            {statusMsg}
          </p>
        )}

        {/* Screenshot preview */}
        {inspectData?.screenshot_base64 && (
          <div className="rounded-xl overflow-hidden border border-white/10 bg-slate-950/70">
            <img
              src={`data:${inspectData.screenshot_mime || 'image/jpeg'};base64,${inspectData.screenshot_base64}`}
              alt="Captured Windows screen inspection"
              className="w-full max-h-56 object-contain"
            />
          </div>
        )}

        {/* Gemini Vision plan */}
        {visionPlan && (
          <div className="rounded-xl bg-slate-950/60 border border-cyan-500/25 p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-cyan-300">
                Planned Steps · {visionPlan.app_detected || appId}
              </span>
              {visionPlan.verification_hint && (
                <span className="text-[11px] text-slate-400">{visionPlan.verification_hint}</span>
              )}
            </div>
            {visionPlan.summary && <p className="text-xs text-slate-300">{visionPlan.summary}</p>}
            <ol className="space-y-1.5 text-xs text-slate-200 list-decimal list-inside">
              {(visionPlan.plan_steps || []).map((st, idx) => (
                <li key={`${st.title}-${idx}`}>
                  <span className="font-medium text-white">{st.title}</span>{' '}
                  <span className="text-[11px] text-cyan-300/90">[{st.method}]</span> —{' '}
                  <span className="text-slate-400">{st.detail}</span>
                </li>
              ))}
            </ol>
            {(visionPlan.safety_warnings || []).length > 0 && (
              <div className="flex items-start gap-2 text-[11px] text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded-lg p-2">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{visionPlan.safety_warnings?.join(' · ')}</span>
              </div>
            )}
          </div>
        )}

        {/* Execution result & honest verification badge */}
        {runResult && (
          <div className="rounded-xl bg-slate-950/70 border border-white/15 p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold">
              {runResult.verified ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span className="text-emerald-300">Verified</span>
                </>
              ) : runResult.ok ? (
                <>
                  <ShieldAlert className="w-4 h-4 text-amber-400" />
                  <span className="text-amber-300">Executed (Not Verified)</span>
                </>
              ) : (
                <>
                  <XCircle className="w-4 h-4 text-rose-400" />
                  <span className="text-rose-300">Failed / Blocked</span>
                </>
              )}
              {typeof runResult.attempts === 'number' && (
                <span className="ml-auto text-[11px] text-slate-400 font-mono">
                  attempts: {runResult.attempts}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-200">{runResult.message}</p>
            {(runResult.steps || []).length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                {runResult.steps?.map((st) => (
                  <div
                    key={st.id}
                    className="rounded-lg bg-white/5 border border-white/10 px-2.5 py-2 text-[11px]"
                  >
                    <div className="font-medium text-white truncate">{st.title}</div>
                    <div className="text-cyan-300 uppercase tracking-wide text-[10px] mt-0.5">
                      {st.status}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Desktop Robot Live Controls strip */}
      <div className="zeva-glass rounded-2xl p-4 flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-slate-300 mr-2">Desktop Robot:</span>
        {ROBOT_ACTIVITIES.map((act) => (
          <button
            key={act.id}
            type="button"
            onClick={() => void handleRobotActivity(act.id)}
            className="px-3 py-1.5 rounded-xl text-xs bg-white/5 border border-white/10 text-slate-200 hover:border-cyan-400/50 hover:text-cyan-200 transition-colors cursor-pointer"
          >
            {act.label}
          </button>
        ))}
        {robotMsg && <span className="text-[11px] text-cyan-300 ml-auto">{robotMsg}</span>}
      </div>
    </div>
  );
}
