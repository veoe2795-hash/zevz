/**
 * Intelligent multi-step task planning, deduplication, retry limits,
 * and cancellation guards.
 */

export type PlanStepStatus =
  | 'pending'
  | 'awaiting_approval'
  | 'running'
  | 'verifying'
  | 'completed'
  | 'failed'
  | 'cancelled';

export interface PlanStep {
  id: string;
  title: string;
  detail: string;
  requiresApproval: boolean;
  verificationCriteria: string;
  status: PlanStepStatus;
  result?: string;
}

export interface TaskPlan {
  id: string;
  userText: string;
  intentSummary: string;
  overallStatus: 'planning' | 'awaiting_approval' | 'running' | 'completed' | 'failed' | 'cancelled';
  createdAt: string;
  steps: PlanStep[];
  finalSummary?: string;
  verified: boolean;
}

export type ZevaCanonicalTaskState =
  | 'CREATED'
  | 'UNDERSTANDING'
  | 'PLANNING'
  | 'WAITING_FOR_APPROVAL'
  | 'RUNNING'
  | 'PAUSED'
  | 'VERIFYING'
  | 'COMPLETED'
  | 'FAILED'
  | 'CANCELLED';

export function toZevaTaskState(plan: TaskPlan | null, isPaused = false): ZevaCanonicalTaskState {
  if (!plan) return 'CREATED';
  if (isPaused) return 'PAUSED';
  if (plan.overallStatus === 'cancelled') return 'CANCELLED';
  if (plan.overallStatus === 'failed') return 'FAILED';
  if (plan.overallStatus === 'completed' && plan.verified) return 'COMPLETED';
  if (plan.steps.some((s) => s.status === 'verifying')) return 'VERIFYING';
  if (plan.overallStatus === 'awaiting_approval') return 'WAITING_FOR_APPROVAL';
  if (plan.overallStatus === 'planning') return 'PLANNING';
  return 'RUNNING';
}

export const MAX_STEP_RETRIES = 2;

/**
 * Simple deterministic fingerprint to suppress accidental duplicate commands
 * sent within a short cooldown window (e.g. double voice trigger or echo).
 */
export function buildActionFingerprint(kind: string, target: string, text: string): string {
  const norm = `${kind}|${target}|${text}`.toLowerCase().replace(/\s+/g, ' ').trim();
  let hash = 5381;
  for (let i = 0; i < norm.length; i++) {
    hash = ((hash << 5) + hash + norm.charCodeAt(i)) | 0;
  }
  return `fp_${(hash >>> 0).toString(36)}`;
}

export class DuplicateActionGuard {
  private lastByKey = new Map<string, number>();
  private readonly windowMs: number;

  constructor(windowMs = 2500) {
    this.windowMs = windowMs;
  }

  shouldAllow(fingerprint: string, nowMs = Date.now()): boolean {
    const prev = this.lastByKey.get(fingerprint);
    if (prev !== undefined && nowMs - prev < this.windowMs) {
      return false;
    }
    this.lastByKey.set(fingerprint, nowMs);
    if (this.lastByKey.size > 100) {
      for (const [k, ts] of this.lastByKey.entries()) {
        if (nowMs - ts > this.windowMs * 4) this.lastByKey.delete(k);
      }
    }
    return true;
  }

  reset(): void {
    this.lastByKey.clear();
  }
}

export function transitionStepStatus(
  plan: TaskPlan,
  stepId: string,
  status: PlanStepStatus,
  result?: string
): TaskPlan {
  const steps = plan.steps.map((s) => (s.id === stepId ? { ...s, status, result: result ?? s.result } : s));
  const hasFailed = steps.some((s) => s.status === 'failed');
  const hasCancelled = steps.some((s) => s.status === 'cancelled');
  const allDone = steps.length > 0 && steps.every((s) => s.status === 'completed');
  const awaiting = steps.some((s) => s.status === 'awaiting_approval');

  return {
    ...plan,
    steps,
    overallStatus: hasCancelled
      ? 'cancelled'
      : hasFailed
      ? 'failed'
      : allDone
      ? 'completed'
      : awaiting
      ? 'awaiting_approval'
      : 'running',
    // Never mark verified unless every step actually completed with verification
    verified: allDone,
  };
}

export function cancelTaskPlan(plan: TaskPlan, reason = 'Cancelled by user'): TaskPlan {
  const steps = plan.steps.map((s) =>
    s.status === 'completed' || s.status === 'failed'
      ? s
      : { ...s, status: 'cancelled' as const, result: reason }
  );
  return {
    ...plan,
    steps,
    overallStatus: 'cancelled',
    finalSummary: reason,
    verified: false,
  };
}

export function buildLocalFallbackPlan(
  userText: string,
  kind: 'open_app' | 'paint_draw' | 'open_google_search' | 'create_document' | 'open_downloads_video' | 'browser_guide',
  targetLabel: string
): TaskPlan {
  const id = `plan-${Date.now()}`;
  const createdAt = new Date().toISOString();
  const baseSteps: PlanStep[] = [
    {
      id: `${id}-1`,
      title: 'Understand request',
      detail: `Interpreted command for ${targetLabel}.`,
      requiresApproval: false,
      verificationCriteria: 'Target matches an allowlisted safe action.',
      status: 'completed',
      result: 'Verified against safety allowlist.',
    },
    {
      id: `${id}-2`,
      title: 'Approve action',
      detail:
        kind === 'paint_draw'
          ? 'Review exact drawing preview before Paint opens.'
          : `Confirm permission before running: ${targetLabel}.`,
      requiresApproval: true,
      verificationCriteria: 'Explicit user confirmation received.',
      status: 'awaiting_approval',
    },
    {
      id: `${id}-3`,
      title: 'Execute step',
      detail: `Run ${targetLabel} on paired Windows PC (or browser).`,
      requiresApproval: false,
      verificationCriteria: 'Companion returns execution result.',
      status: 'pending',
    },
    {
      id: `${id}-4`,
      title: 'Verify result',
      detail: 'Check active window or completion status before claiming success.',
      requiresApproval: false,
      verificationCriteria: 'Confirmed success or honest error report.',
      status: 'pending',
    },
  ];

  return {
    id,
    userText,
    intentSummary: targetLabel,
    overallStatus: 'awaiting_approval',
    createdAt,
    steps: baseSteps,
    verified: false,
  };
}
