'use client';

import { CheckCircle2, Circle, Clock, Loader2, ShieldAlert, XCircle, Ban } from 'lucide-react';
import type { PlanStepStatus, TaskPlan } from '@/lib/task-planner';

interface TaskTimelineProps {
  plan: TaskPlan | null;
  heading: string;
  onCancel?: () => void;
}

function StepIcon({ status }: { status: PlanStepStatus }) {
  if (status === 'completed') return <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />;
  if (status === 'running' || status === 'verifying')
    return <Loader2 className="w-4 h-4 text-cyan-400 animate-spin shrink-0 mt-0.5" />;
  if (status === 'awaiting_approval')
    return <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />;
  if (status === 'failed') return <XCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />;
  if (status === 'cancelled') return <Ban className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />;
  return <Circle className="w-4 h-4 text-[#4A6390] shrink-0 mt-0.5" />;
}

export function TaskTimeline({ plan, heading, onCancel }: TaskTimelineProps) {
  if (!plan) return null;

  const canCancel =
    plan.overallStatus === 'planning' ||
    plan.overallStatus === 'awaiting_approval' ||
    plan.overallStatus === 'running';

  return (
    <section className="rounded-2xl border border-[#182947] bg-[#081226] p-5 space-y-4">
      <div className="flex items-start justify-between gap-4 border-b border-[#14233F] pb-3">
        <div>
          <h2 className="text-sm font-semibold text-[#F1F5FF]">{heading}</h2>
          <p className="text-xs text-[#8FA3C8] mt-0.5">{plan.intentSummary}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`text-xs font-medium capitalize ${
              plan.overallStatus === 'completed' && plan.verified
                ? 'text-emerald-400'
                : plan.overallStatus === 'failed'
                ? 'text-red-400'
                : plan.overallStatus === 'cancelled'
                ? 'text-[#8FA3C8]'
                : 'text-cyan-300'
            }`}
          >
            {plan.overallStatus === 'completed' && plan.verified
              ? 'Verified'
              : plan.overallStatus.replace('_', ' ')}
          </span>
          {canCancel && onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="px-2.5 py-1 text-xs font-medium rounded-md border border-[#223963] text-[#CFE0FF] hover:bg-[#10203E] cursor-pointer"
            >
              Cancel
            </button>
          )}
        </div>
      </div>

      <ol className="space-y-3">
        {plan.steps.map((step) => (
          <li key={step.id} className="flex items-start gap-3">
            <StepIcon status={step.status} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-[#E8EEFC]">{step.title}</span>
                {step.requiresApproval && (
                  <span className="text-[11px] text-amber-300 flex items-center gap-1">
                    <Clock className="w-3 h-3" /> Approval required
                  </span>
                )}
              </div>
              <p className="text-xs text-[#8FA3C8] mt-0.5">{step.detail}</p>
              {step.result && (
                <p className="text-xs text-cyan-200/90 mt-1">{step.result}</p>
              )}
            </div>
          </li>
        ))}
      </ol>

      {plan.finalSummary && (
        <p className="text-xs text-[#CFE0FF] pt-2 border-t border-[#14233F]">
          {plan.finalSummary}
        </p>
      )}
    </section>
  );
}
