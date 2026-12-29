import { NextRequest, NextResponse } from 'next/server';
import { ai } from '@/lib/gemini';
import { getConfiguredModels, withTransientRetry } from '@/lib/model-config';

export async function POST(req: NextRequest) {
  if (!process.env.GEMINI_API_KEY) {
    return NextResponse.json(
      { error: 'GEMINI_API_KEY is not configured on the server.' },
      { status: 503 }
    );
  }

  let body: { text?: unknown; mode?: unknown };
  try {
    body = (await req.json()) as { text?: unknown; mode?: unknown };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const mode = body.mode === 'browser_form' ? 'browser_form' : 'task_plan';
  if (!text || text.length > 4000) {
    return NextResponse.json(
      { error: 'Input text must be between 1 and 4000 characters.' },
      { status: 400 }
    );
  }

  const { textModel } = getConfiguredModels();

  try {
    if (mode === 'browser_form') {
      const { result } = await withTransientRetry(() =>
        ai.interactions.create({
          model: textModel,
          input: `Analyze this visible webpage / form content pasted by the user and explain what information each field needs, in simple Hindi and English. NEVER invent personal information, passwords, or OTPs. If the user asks about creating a Gmail/Google or YouTube account, instruct them to complete identity verification, CAPTCHA, and consent directly on the official website.\n\nContent:\n${text}`,
          system_instruction:
            'You are a permission-based browser form helper. Never ask for or store passwords/OTPs. Never suggest bypassing CAPTCHA or verification.',
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                page_summary_hi: { type: 'string' },
                page_summary_en: { type: 'string' },
                fields: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      label: { type: 'string' },
                      what_to_enter_hi: { type: 'string' },
                      sensitive: { type: 'boolean' },
                      required: { type: 'boolean' },
                    },
                    required: ['label', 'what_to_enter_hi', 'sensitive', 'required'],
                  },
                },
                safety_note: { type: 'string' },
              },
              required: ['page_summary_hi', 'page_summary_en', 'fields', 'safety_note'],
            },
          },
        })
      );
      const parsed = JSON.parse(result.output_text?.trim() || '{}');
      return NextResponse.json(parsed);
    }

    const { result } = await withTransientRetry(() =>
      ai.interactions.create({
        model: textModel,
        input: `Create a clear, safe step-by-step execution plan for this user request:\n"${text}"`,
        system_instruction:
          'Break requests into 3-5 concrete steps: understand, approve (if desktop/browser action), execute, verify, deliver. Never include arbitrary shell commands, password access, or CAPTCHA bypass.',
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              intent_summary: { type: 'string' },
              steps: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    title: { type: 'string' },
                    detail: { type: 'string' },
                    requires_approval: { type: 'boolean' },
                    verification_criteria: { type: 'string' },
                  },
                  required: ['title', 'detail', 'requires_approval', 'verification_criteria'],
                },
              },
            },
            required: ['intent_summary', 'steps'],
          },
        },
      })
    );

    const parsed = JSON.parse(result.output_text?.trim() || '{}') as {
      intent_summary?: string;
      steps?: Array<{
        title: string;
        detail: string;
        requires_approval: boolean;
        verification_criteria: string;
      }>;
    };

    const planId = `plan-${Date.now()}`;
    return NextResponse.json({
      id: planId,
      userText: text,
      intentSummary: parsed.intent_summary || text,
      overallStatus: 'awaiting_approval',
      createdAt: new Date().toISOString(),
      verified: false,
      steps: (parsed.steps || []).slice(0, 6).map((s, idx) => ({
        id: `${planId}-${idx + 1}`,
        title: s.title,
        detail: s.detail,
        requiresApproval: Boolean(s.requires_approval),
        verificationCriteria: s.verification_criteria,
        status: idx === 0 ? 'completed' : s.requires_approval ? 'awaiting_approval' : 'pending',
      })),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 200) : 'Planning error';
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
