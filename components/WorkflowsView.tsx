'use client';

import React, { useState } from 'react';
import {
  Globe,
  Code2,
  ShieldCheck,
  Film,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  Lock,
  ExternalLink,
  Copy,
  Check,
  RefreshCw,
  RotateCcw,
  Activity,
  Play,
} from 'lucide-react';
import {
  runCompanionBrowserWorkflow,
  type CompanionBrowserWorkflowResult,
} from '@/lib/companion-client';

interface WorkflowsViewProps {
  mode: 'browser' | 'coding' | 'permissions';
  onSendCommand: (prompt: string) => void;
  companionConnected: boolean;
  companionUrl?: string;
  pairingToken?: string;
  onOpenSettings: () => void;
}

interface FlowPlan {
  concept: string;
  main_prompt: string;
  shot_list: Array<{ shot: number; duration_sec: number; camera: string; prompt: string }>;
  credit_checklist: string[];
  safety_note: string;
  serviceUrl?: string;
  model?: string;
}

interface AIStudioPlan {
  project_summary: string;
  development_prompt: string;
  architecture_checklist: string[];
  acceptance_checks: string[];
  security_checks: string[];
  serviceUrl?: string;
  model?: string;
}

interface RepairPlan {
  root_cause: string;
  severity: string;
  correction_prompt: string;
  recheck_steps: string[];
  can_retry_safely: boolean;
  attempt: number;
  maxRetries: number;
  remainingRetries: number;
}

interface PreviewCheckResult {
  url: string;
  httpStatus: number;
  healthy: boolean;
  latencyMs: number;
  contentType?: string;
  errorSnippet?: string;
  checkedAt: string;
}

const MAX_REPAIR_ATTEMPTS = 3;

export function WorkflowsView({
  mode,
  onSendCommand,
  companionConnected,
  companionUrl = '',
  pairingToken = '',
  onOpenSettings,
}: WorkflowsViewProps) {
  // Google Flow state
  const [flowIdea, setFlowIdea] = useState('');
  const [flowDuration, setFlowDuration] = useState('8s');
  const [flowAspect, setFlowAspect] = useState('16:9');
  const [flowStyle, setFlowStyle] = useState('cinematic');
  const [flowLoading, setFlowLoading] = useState(false);
  const [flowError, setFlowError] = useState('');
  const [flowPlan, setFlowPlan] = useState<FlowPlan | null>(null);
  const [creditApproved, setCreditApproved] = useState(false);
  const [flowRunLoading, setFlowRunLoading] = useState(false);
  const [flowRunResult, setFlowRunResult] = useState<CompanionBrowserWorkflowResult | null>(null);

  // Google AI Studio state
  const [codeGoal, setCodeGoal] = useState('');
  const [stack, setStack] = useState('Next.js + React + Tailwind');
  const [studioLoading, setStudioLoading] = useState(false);
  const [studioError, setStudioError] = useState('');
  const [studioPlan, setStudioPlan] = useState<AIStudioPlan | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewChecking, setPreviewChecking] = useState(false);
  const [previewResult, setPreviewResult] = useState<PreviewCheckResult | null>(null);
  const [errorLog, setErrorLog] = useState('');
  const [repairAttempt, setRepairAttempt] = useState(0);
  const [repairLoading, setRepairLoading] = useState(false);
  const [repairResult, setRepairResult] = useState<RepairPlan | null>(null);
  const [studioRunLoading, setStudioRunLoading] = useState(false);
  const [studioRunResult, setStudioRunResult] = useState<CompanionBrowserWorkflowResult | null>(null);

  // Clipboard feedback
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyText = (key: string, text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
  };

  const generateFlowPlan = async () => {
    const idea = flowIdea.trim();
    if (!idea) {
      setFlowError('Describe your video idea first.');
      return;
    }
    setFlowError('');
    setFlowLoading(true);
    setFlowPlan(null);
    setFlowRunResult(null);
    try {
      const res = await fetch('/api/agent/workflows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'flow_prompt',
          idea,
          duration: flowDuration,
          aspectRatio: flowAspect,
          style: flowStyle,
        }),
      });
      const data = (await res.json()) as FlowPlan & { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setFlowError(data.error || 'Could not generate Google Flow prompt plan.');
        return;
      }
      setFlowPlan(data);
    } catch {
      setFlowError('Network error while calling workflow planner.');
    } finally {
      setFlowLoading(false);
    }
  };

  const runFlowOnCompanion = async () => {
    const prompt = flowPlan?.main_prompt || flowIdea.trim();
    if (!prompt) {
      setFlowError('Generate a prompt plan or enter a prompt first.');
      return;
    }
    setFlowError('');
    setFlowRunLoading(true);
    setFlowRunResult(null);
    try {
      const res = await runCompanionBrowserWorkflow(companionUrl, pairingToken, {
        workflow: 'google_flow',
        prompt,
        credit_approval: creditApproved,
        timeout_s: 90,
      });
      setFlowRunResult(res);
    } finally {
      setFlowRunLoading(false);
    }
  };

  const generateStudioPrompt = async () => {
    const requirements = codeGoal.trim();
    if (!requirements) {
      setStudioError('Enter your website requirements first.');
      return;
    }
    setStudioError('');
    setStudioLoading(true);
    setStudioPlan(null);
    try {
      const res = await fetch('/api/agent/workflows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'ai_studio_prompt', requirements, stack }),
      });
      const data = (await res.json()) as AIStudioPlan & { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setStudioError(data.error || 'Could not generate AI Studio prompt.');
        return;
      }
      setStudioPlan(data);
    } catch {
      setStudioError('Network error while generating development prompt.');
    } finally {
      setStudioLoading(false);
    }
  };

  const checkPreviewHealth = async () => {
    const url = previewUrl.trim();
    if (!url) {
      setStudioError('Enter a preview URL (https:// or http://localhost:...).');
      return;
    }
    setStudioError('');
    setPreviewChecking(true);
    setPreviewResult(null);
    try {
      const res = await fetch('/api/agent/workflows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'check_preview', previewUrl: url }),
      });
      const data = (await res.json()) as PreviewCheckResult & { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setStudioError(data.error || 'Preview URL check failed.');
        return;
      }
      setPreviewResult(data);
      if (!data.healthy && data.errorSnippet && !errorLog.trim()) {
        setErrorLog(`HTTP ${data.httpStatus} from ${data.url}: ${data.errorSnippet}`);
      }
    } catch {
      setStudioError('Could not reach preview health check endpoint.');
    } finally {
      setPreviewChecking(false);
    }
  };

  const analyzeAndRepair = async () => {
    const cleanErr = errorLog.trim();
    if (!cleanErr) {
      setStudioError('Paste a visible error or failed preview output first.');
      return;
    }
    const nextAttempt = repairAttempt + 1;
    if (nextAttempt > MAX_REPAIR_ATTEMPTS) {
      setStudioError(
        `Bounded retry limit reached (${MAX_REPAIR_ATTEMPTS}/${MAX_REPAIR_ATTEMPTS}). Review manually or reset counter.`
      );
      return;
    }
    setStudioError('');
    setRepairLoading(true);
    try {
      const res = await fetch('/api/agent/workflows', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'ai_studio_repair',
          requirements: codeGoal.trim(),
          errorLog: cleanErr,
          attempt: nextAttempt,
        }),
      });
      const data = (await res.json()) as RepairPlan & { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setStudioError(data.error || 'Repair analysis failed.');
        return;
      }
      setRepairAttempt(nextAttempt);
      setRepairResult(data);
    } catch {
      setStudioError('Network error during error analysis.');
    } finally {
      setRepairLoading(false);
    }
  };

  const inspectStudioOnCompanion = async () => {
    setStudioError('');
    setStudioRunLoading(true);
    setStudioRunResult(null);
    try {
      const res = await runCompanionBrowserWorkflow(companionUrl, pairingToken, {
        workflow: 'ai_studio',
        requirements: codeGoal.trim() || 'Inspect active AI Studio preview',
        attempt: Math.min(MAX_REPAIR_ATTEMPTS, Math.max(1, repairAttempt || 1)),
      });
      setStudioRunResult(res);
      if (res.visible_errors && res.visible_errors.length > 0) {
        setErrorLog(res.visible_errors.join('\n'));
      }
    } finally {
      setStudioRunLoading(false);
    }
  };

  if (mode === 'browser') {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#182947] pb-4">
          <div>
            <h2 className="text-xl font-semibold text-[#f1f5ff]">
              Google Flow &amp; Intelligent Browser Workflows
            </h2>
            <p className="mt-1 text-sm text-[#7e94bb]">
              Build structured prompts, verify credits, run with explicit approval on your paired
              Windows PC, and verify downloaded video files with SHA-256. ZEVA never bypasses
              login, OTP, CAPTCHA, or payment confirmation.
            </p>
          </div>
          <a
            href="https://labs.google/fx/tools/flow"
            target="_blank"
            rel="noopener noreferrer"
            className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-blue-400/25 bg-[#0a1126] px-3.5 py-2 text-xs font-medium text-cyan-300 hover:border-cyan-400/50"
          >
            Open Google Flow
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        {flowError && (
          <div role="alert" className="rounded-xl border border-rose-500/35 bg-rose-950/30 px-4 py-3 text-xs text-rose-200">
            {flowError}
          </div>
        )}

        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-4 rounded-2xl border border-blue-400/15 bg-[#0a1126]/75 p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#f1f5ff]">
              <Film className="h-4 w-4 text-purple-400" />
              1. Generate Structured Google Flow Prompt Plan
            </div>
            <textarea
              rows={3}
              value={flowIdea}
              onChange={(e) => setFlowIdea(e.target.value)}
              placeholder="e.g. 8s cinematic sunrise drone flyover across futuristic Jaipur skyline, warm golden fog, smooth push-in"
              className="w-full rounded-lg border border-blue-400/20 bg-[#050b18] px-3 py-2 text-xs text-[#f1f5ff] placeholder:text-[#64748b] focus:border-cyan-400 focus:outline-none"
            />
            <div className="grid grid-cols-3 gap-2">
              <select
                aria-label="Duration"
                value={flowDuration}
                onChange={(e) => setFlowDuration(e.target.value)}
                className="rounded-lg border border-blue-400/20 bg-[#050b18] px-2.5 py-2 text-xs text-[#e2e8f0]"
              >
                <option value="5s">5 seconds</option>
                <option value="8s">8 seconds</option>
                <option value="15s">15 seconds</option>
                <option value="30s">30 seconds</option>
              </select>
              <select
                aria-label="Aspect Ratio"
                value={flowAspect}
                onChange={(e) => setFlowAspect(e.target.value)}
                className="rounded-lg border border-blue-400/20 bg-[#050b18] px-2.5 py-2 text-xs text-[#e2e8f0]"
              >
                <option value="16:9">16:9 Landscape</option>
                <option value="9:16">9:16 Vertical</option>
                <option value="1:1">1:1 Square</option>
              </select>
              <select
                aria-label="Visual Style"
                value={flowStyle}
                onChange={(e) => setFlowStyle(e.target.value)}
                className="rounded-lg border border-blue-400/20 bg-[#050b18] px-2.5 py-2 text-xs text-[#e2e8f0]"
              >
                <option value="cinematic">Cinematic</option>
                <option value="documentary">Documentary</option>
                <option value="3d animation">3D Animation</option>
                <option value="minimalist product">Product Studio</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void generateFlowPlan()}
                disabled={flowLoading}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
              >
                {flowLoading ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <ArrowRight className="h-3.5 w-3.5" />
                )}
                {flowLoading ? 'Planning...' : 'Generate Prompt Plan'}
              </button>
              <button
                type="button"
                onClick={() =>
                  onSendCommand(
                    `Create a concise Hindi/English Google Flow video plan with credit safety reminder for: ${flowIdea.trim() || 'futuristic sunrise drone clip'}`
                  )
                }
                className="rounded-lg border border-blue-400/20 bg-[#050b18] px-3 py-2 text-xs text-[#b7c7e8] hover:border-cyan-400/40"
              >
                Discuss in Chat
              </button>
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-blue-400/15 bg-[#0a1126]/75 p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#f1f5ff]">
                <Globe className="h-4 w-4 text-cyan-400" />
                2. Credit Gate &amp; Companion Run
              </div>
              <span
                className={`text-[11px] font-medium ${
                  companionConnected ? 'text-emerald-400' : 'text-amber-300'
                }`}
              >
                {companionConnected ? 'Companion Paired' : 'Companion Offline'}
              </span>
            </div>
            <p className="text-xs leading-relaxed text-[#7e94bb]">
              On your Windows PC, Playwright opens official{' '}
              <code className="font-mono text-cyan-200">labs.google/fx/tools/flow</code>, stops at
              any login/OTP/CAPTCHA/payment screen, checks visible credits, waits for approval, and
              verifies the saved video container bytes &amp; SHA-256.
            </p>
            <label className="flex items-start gap-2.5 rounded-lg border border-blue-400/15 bg-[#050b18]/80 p-3 text-xs text-[#cfe0ff] cursor-pointer">
              <input
                type="checkbox"
                checked={creditApproved}
                onChange={(e) => setCreditApproved(e.target.checked)}
                className="mt-0.5 accent-cyan-400"
              />
              <span>
                I explicitly approve checking credits and triggering Generate if I am already signed
                in manually. (Leave unchecked to open and inspect credit balance only.)
              </span>
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void runFlowOnCompanion()}
                disabled={flowRunLoading || !companionConnected}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-45"
              >
                {flowRunLoading ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Play className="h-3.5 w-3.5" />
                )}
                {flowRunLoading ? 'Running on PC...' : 'Run on Paired Companion'}
              </button>
              {!companionConnected && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="rounded-lg border border-blue-400/20 px-3 py-2 text-xs text-cyan-300 hover:border-cyan-400/40"
                >
                  Pair Windows PC
                </button>
              )}
            </div>
            {flowRunResult && (
              <div
                className={`rounded-xl border p-3 text-xs space-y-1.5 ${
                  flowRunResult.verified
                    ? 'border-emerald-500/40 bg-emerald-950/25 text-emerald-100'
                    : flowRunResult.status === 'awaiting_manual_user' ||
                      flowRunResult.status === 'awaiting_credit_approval'
                    ? 'border-amber-500/40 bg-amber-950/25 text-amber-100'
                    : 'border-rose-500/40 bg-rose-950/25 text-rose-100'
                }`}
              >
                <div className="font-semibold">
                  Status: {flowRunResult.status || (flowRunResult.ok ? 'ok' : 'failed')}
                  {typeof flowRunResult.visible_credits === 'number'
                    ? ` · ${flowRunResult.visible_credits} visible credits`
                    : ''}
                </div>
                <p>{flowRunResult.message}</p>
                {flowRunResult.verification?.sha256 && (
                  <p className="font-mono text-[11px] text-emerald-200/90 break-all">
                    Verified {flowRunResult.verification.filename} (
                    {flowRunResult.verification.bytes} bytes,{' '}
                    {flowRunResult.verification.detected_format}) · SHA-256:{' '}
                    {flowRunResult.verification.sha256}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        {flowPlan && (
          <div className="rounded-2xl border border-blue-400/15 bg-[#0a1126]/75 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-[#f1f5ff]">{flowPlan.concept}</h3>
                {flowPlan.model && (
                  <p className="text-[11px] font-mono text-[#7e94bb]">Planned via {flowPlan.model}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => copyText('flow_main', flowPlan.main_prompt)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-blue-400/20 bg-[#050b18] px-3 py-1.5 text-xs text-cyan-300 hover:border-cyan-400/40"
              >
                {copiedKey === 'flow_main' ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedKey === 'flow_main' ? 'Copied' : 'Copy Main Prompt'}
              </button>
            </div>
            <div className="rounded-lg border border-blue-400/15 bg-[#050b18] p-3 text-xs leading-relaxed text-[#e2e8f0]">
              {flowPlan.main_prompt}
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {flowPlan.shot_list.map((shot) => (
                <div key={shot.shot} className="rounded-xl border border-blue-400/15 bg-[#050b18]/80 p-3.5 text-xs space-y-1">
                  <div className="flex items-center justify-between text-cyan-300 font-medium tabular-nums">
                    <span>Shot {shot.shot}</span>
                    <span>
                      {shot.duration_sec}s · {shot.camera}
                    </span>
                  </div>
                  <p className="text-[#cfe0ff] leading-relaxed">{shot.prompt}</p>
                </div>
              ))}
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-xl bg-[#050b18]/60 p-3.5">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#7e94bb]">
                  Pre-Generation Credit Checklist
                </div>
                <ul className="mt-2 space-y-1.5 text-xs text-[#b7c7e8]">
                  {flowPlan.credit_checklist.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-cyan-400" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="flex items-start gap-2 rounded-xl border border-amber-400/20 bg-amber-500/5 p-3.5 text-xs text-amber-100/90">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
                <span>{flowPlan.safety_note}</span>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (mode === 'coding') {
    const limitReached = repairAttempt >= MAX_REPAIR_ATTEMPTS;
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#182947] pb-4">
          <div>
            <h2 className="text-xl font-semibold text-[#f1f5ff]">
              Google AI Studio Website Workflow
            </h2>
            <p className="mt-1 text-sm text-[#7e94bb]">
              Turn website requirements into structured build prompts, verify live preview URLs, and
              generate surgical repair instructions bounded to {MAX_REPAIR_ATTEMPTS} retry attempts.
            </p>
          </div>
          <a
            href="https://aistudio.google.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-blue-400/25 bg-[#0a1126] px-3.5 py-2 text-xs font-medium text-cyan-300 hover:border-cyan-400/50"
          >
            Open AI Studio
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>

        {studioError && (
          <div role="alert" className="rounded-xl border border-rose-500/35 bg-rose-950/30 px-4 py-3 text-xs text-rose-200">
            {studioError}
          </div>
        )}

        <div className="rounded-2xl border border-blue-400/15 bg-[#0a1126]/75 p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#f1f5ff]">
            <Code2 className="h-4 w-4 text-purple-400" />
            1. Requirements → Build Prompt
          </div>
          <textarea
            rows={3}
            value={codeGoal}
            onChange={(e) => setCodeGoal(e.target.value)}
            placeholder="Describe pages, data model, responsive layout, authentication, and key user flows..."
            className="w-full rounded-lg border border-blue-400/20 bg-[#050b18] px-3 py-2 text-xs text-[#f1f5ff] placeholder:text-[#64748b] focus:border-cyan-400 focus:outline-none"
          />
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Target stack"
              value={stack}
              onChange={(e) => setStack(e.target.value)}
              className="rounded-lg border border-blue-400/20 bg-[#050b18] px-3 py-2 text-xs text-[#e2e8f0]"
            >
              <option value="Next.js + React + Tailwind">Next.js + React + Tailwind</option>
              <option value="React + Vite + TypeScript">React + Vite + TypeScript</option>
              <option value="Full-stack Express + React">Full-stack Express + React</option>
              <option value="Python FastAPI + HTML">Python FastAPI + HTML</option>
            </select>
            <button
              type="button"
              onClick={() => void generateStudioPrompt()}
              disabled={studioLoading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-50"
            >
              {studioLoading ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ArrowRight className="h-3.5 w-3.5" />
              )}
              {studioLoading ? 'Generating...' : 'Generate Build Prompt'}
            </button>
            <button
              type="button"
              onClick={() => void inspectStudioOnCompanion()}
              disabled={studioRunLoading || !companionConnected}
              className="inline-flex items-center gap-1.5 rounded-lg border border-blue-400/20 bg-[#050b18] px-3 py-2 text-xs text-[#e2e8f0] hover:border-cyan-400/40 disabled:opacity-45"
            >
              {studioRunLoading ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Globe className="h-3.5 w-3.5" />
              )}
              Inspect via Companion
            </button>
          </div>

          {studioRunResult && (
            <div className="rounded-lg border border-blue-400/20 bg-[#050b18] p-3 text-xs text-[#cfe0ff]">
              <strong className="text-cyan-300">
                Companion Inspection ({studioRunResult.status}):
              </strong>{' '}
              {studioRunResult.message}
            </div>
          )}

          {studioPlan && (
            <div className="space-y-3 border-t border-blue-400/15 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold text-[#f1f5ff]">{studioPlan.project_summary}</p>
                <button
                  type="button"
                  onClick={() => copyText('studio_prompt', studioPlan.development_prompt)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-400/20 bg-[#050b18] px-3 py-1.5 text-xs text-cyan-300 hover:border-cyan-400/40"
                >
                  {copiedKey === 'studio_prompt' ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  {copiedKey === 'studio_prompt' ? 'Copied' : 'Copy Build Prompt'}
                </button>
              </div>
              <pre className="max-h-64 overflow-y-auto whitespace-pre-wrap rounded-lg border border-blue-400/15 bg-[#050b18] p-3 font-mono text-[11px] leading-relaxed text-[#dbeafe]">
                {studioPlan.development_prompt}
              </pre>
              <div className="grid gap-3 md:grid-cols-3 text-xs">
                {[
                  { title: 'Architecture', items: studioPlan.architecture_checklist },
                  { title: 'Acceptance Checks', items: studioPlan.acceptance_checks },
                  { title: 'Security Checks', items: studioPlan.security_checks },
                ].map((col) => (
                  <div key={col.title} className="rounded-xl bg-[#050b18]/70 p-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#7e94bb]">
                      {col.title}
                    </div>
                    <ul className="mt-2 space-y-1 text-[#b7c7e8]">
                      {col.items.map((item) => (
                        <li key={item} className="flex items-start gap-1.5">
                          <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-cyan-400" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Real Preview Check & Bounded Repair Loop */}
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-blue-400/15 bg-[#0a1126]/75 p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#f1f5ff]">
              <Activity className="h-4 w-4 text-cyan-400" />
              2. Live Preview Health Check
            </div>
            <p className="text-xs text-[#7e94bb]">
              Performs a real HTTP GET check (blocks private LAN and metadata addresses). External
              URLs require <code className="font-mono">https://</code>; local dev allows{' '}
              <code className="font-mono">http://localhost</code>.
            </p>
            <div className="flex gap-2">
              <input
                type="url"
                value={previewUrl}
                onChange={(e) => setPreviewUrl(e.target.value)}
                placeholder="https://your-preview-url.example"
                className="flex-1 min-w-0 rounded-lg border border-blue-400/20 bg-[#050b18] px-3 py-2 text-xs text-[#f1f5ff] placeholder:text-[#64748b] focus:border-cyan-400 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void checkPreviewHealth()}
                disabled={previewChecking}
                className="whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-50"
              >
                {previewChecking && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
                Check URL
              </button>
            </div>
            {previewResult && (
              <div
                className={`rounded-lg border p-3 text-xs tabular-nums ${
                  previewResult.healthy
                    ? 'border-emerald-500/40 bg-emerald-950/25 text-emerald-200'
                    : 'border-rose-500/40 bg-rose-950/25 text-rose-200'
                }`}
              >
                <div className="font-semibold">
                  {previewResult.healthy ? 'Reachable' : 'Issue Detected'} · HTTP{' '}
                  {previewResult.httpStatus || 'ERR'} · {previewResult.latencyMs} ms
                </div>
                {previewResult.errorSnippet && (
                  <p className="mt-1 font-mono text-[11px] opacity-90">{previewResult.errorSnippet}</p>
                )}
              </div>
            )}
          </div>

          <div className="rounded-2xl border border-blue-400/15 bg-[#0a1126]/75 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#f1f5ff]">
                <AlertTriangle className="h-4 w-4 text-amber-300" />
                3. Bounded Error Repair ({repairAttempt}/{MAX_REPAIR_ATTEMPTS})
              </div>
              {repairAttempt > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setRepairAttempt(0);
                    setRepairResult(null);
                    setStudioError('');
                  }}
                  className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:underline"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              )}
            </div>
            <textarea
              rows={3}
              value={errorLog}
              onChange={(e) => setErrorLog(e.target.value)}
              placeholder="Paste visible build error, console error, or failed preview snippet..."
              className="w-full rounded-lg border border-blue-400/20 bg-[#050b18] px-3 py-2 font-mono text-[11px] text-[#f1f5ff] placeholder:text-[#64748b] focus:border-cyan-400 focus:outline-none"
            />
            <button
              type="button"
              onClick={() => void analyzeAndRepair()}
              disabled={repairLoading || limitReached}
              className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-400 disabled:opacity-45"
            >
              {repairLoading && <RefreshCw className="h-3.5 w-3.5 animate-spin" />}
              {limitReached
                ? `Retry Limit Reached (${MAX_REPAIR_ATTEMPTS}/${MAX_REPAIR_ATTEMPTS})`
                : 'Analyze Error & Generate Fix'}
            </button>

            {repairResult && (
              <div className="space-y-2 rounded-xl border border-blue-400/20 bg-[#050b18] p-3 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-amber-300">
                    Attempt {repairResult.attempt}/{repairResult.maxRetries} · {repairResult.severity}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText('repair_fix', repairResult.correction_prompt)}
                    className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:underline"
                  >
                    {copiedKey === 'repair_fix' ? (
                      <Check className="h-3 w-3" />
                    ) : (
                      <Copy className="h-3 w-3" />
                    )}
                    Copy Fix Prompt
                  </button>
                </div>
                <p className="text-[#cfe0ff]">
                  <strong>Root Cause:</strong> {repairResult.root_cause}
                </p>
                <p className="font-mono text-[11px] text-[#dbeafe] whitespace-pre-wrap">
                  {repairResult.correction_prompt}
                </p>
                <ul className="space-y-1 text-[#b7c7e8]">
                  {repairResult.recheck_steps.map((s) => (
                    <li key={s} className="flex items-start gap-1.5">
                      <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-400" />
                      <span>{s}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Permissions overview
  const permissionRows = [
    {
      title: 'Microphone Access',
      state: 'Explicit opt-in per session',
      detail: 'Browser only activates mic when you start Live Voice or tab Wake-Word standby. Never records secretly in the background.',
    },
    {
      title: 'Screen Reading (Single Capture)',
      state: 'Approval required every time',
      detail: 'Captures one screenshot only after Windows Companion approval. Never reads passwords, OTPs, or banking fields.',
    },
    {
      title: 'Windows Desktop & Browser Automation',
      state: 'Allowlisted & Approval-gated',
      detail: 'Only Paint, Excel, PowerPoint, Word, Chrome, official Google Flow / AI Studio hosts, and approved folder documents are permitted. Never bypasses login, OTP, CAPTCHA, or payments.',
    },
    {
      title: 'API Keys & Pairing Tokens',
      state: 'Server / Credential Manager only',
      detail: 'Provider API keys live strictly on the server or in Windows Credential Manager. Local pairing tokens live in memory only, and remote relay tokens are SHA-256 hashed.',
    },
    {
      title: 'Credit Spending & Publishing',
      state: 'Manual confirmation required',
      detail: 'ZEVA never spends paid credits, purchases items, submits forms, or publishes websites without explicit user confirmation.',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#f1f5ff]">Permissions &amp; Safety</h2>
          <p className="mt-1 text-sm text-[#7e94bb]">
            Every sensitive desktop, voice, vision, browser, or network action is protected by explicit allowlists and user approval.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenSettings}
          className="whitespace-nowrap shrink-0 rounded-lg border border-blue-400/25 bg-[#0a1126] px-3.5 py-2 text-xs font-medium text-[#e2e8f0] hover:border-cyan-400/40"
        >
          Open Pairing &amp; Voice Settings
        </button>
      </div>

      <div className="divide-y divide-blue-400/10 rounded-2xl border border-blue-400/15 bg-[#0a1126]/75">
        {permissionRows.map((row) => (
          <div key={row.title} className="flex flex-col gap-1 p-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" />
              <div>
                <div className="text-sm font-medium text-[#f1f5ff]">{row.title}</div>
                <p className="mt-0.5 text-xs leading-relaxed text-[#7e94bb]">{row.detail}</p>
              </div>
            </div>
            <span className="mt-1 sm:mt-0 whitespace-nowrap shrink-0 inline-flex items-center gap-1 text-xs font-medium text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" />
              {row.state}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
