import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { normalizeBaseUrl } from '../lib/companion-client';
import { validateDrawingPlan } from '../lib/drawing-plans';
import {
  chunkText,
  retrieveRelevantSnippets,
  type KnowledgeDocument,
} from '../lib/knowledge';
import { RemoteRelayStore } from '../lib/remote-relay';
import {
  buildActionFingerprint,
  buildLocalFallbackPlan,
  cancelTaskPlan,
  DuplicateActionGuard,
  transitionStepStatus,
} from '../lib/task-planner';

describe('companion-client URL security', () => {
  it('allows loopback http origins and strips trailing slashes', () => {
    const res = normalizeBaseUrl('http://127.0.0.1:8765///');
    assert.equal(res.ok, true);
    if (res.ok) assert.equal(res.url, 'http://127.0.0.1:8765');

    const local = normalizeBaseUrl('http://localhost:8765');
    assert.equal(local.ok, true);
  });

  it('blocks non-loopback hosts and invalid schemes', () => {
    assert.equal(normalizeBaseUrl('https://evil.example.com:8765').ok, false);
    assert.equal(normalizeBaseUrl('http://192.168.1.50:8765').ok, false);
    assert.equal(normalizeBaseUrl('javascript:alert(1)').ok, false);
    assert.equal(normalizeBaseUrl('not-a-url').ok, false);
  });
});

describe('task-planner guards and state transitions', () => {
  it('suppresses duplicate fingerprints inside cooldown window', () => {
    const guard = new DuplicateActionGuard(2500);
    const fp = buildActionFingerprint('open_app', 'paint', 'Paint kholo');
    assert.equal(guard.shouldAllow(fp, 1000), true);
    assert.equal(guard.shouldAllow(fp, 2000), false);
    assert.equal(guard.shouldAllow(fp, 3600), true);
  });

  it('never marks a plan verified until every step completes', () => {
    let plan = buildLocalFallbackPlan('Paint mein ghar banao', 'paint_draw', 'Paint: house');
    assert.equal(plan.verified, false);
    assert.equal(plan.overallStatus, 'awaiting_approval');

    plan = transitionStepStatus(plan, plan.steps[1].id, 'completed', 'User approved');
    assert.equal(plan.verified, false);
    assert.equal(plan.overallStatus, 'running');

    plan = transitionStepStatus(plan, plan.steps[2].id, 'completed', 'Executed');
    assert.equal(plan.verified, false);

    plan = transitionStepStatus(plan, plan.steps[3].id, 'completed', 'Paint window verified');
    assert.equal(plan.verified, true);
    assert.equal(plan.overallStatus, 'completed');
  });

  it('cancels remaining steps and keeps verified false', () => {
    const plan = buildLocalFallbackPlan('Chrome kholo', 'open_app', 'Chrome');
    const cancelled = cancelTaskPlan(plan, 'Emergency stop');
    assert.equal(cancelled.overallStatus, 'cancelled');
    assert.equal(cancelled.verified, false);
    assert.equal(cancelled.steps[0].status, 'completed');
    assert.equal(cancelled.steps[1].status, 'cancelled');
  });
});

describe('knowledge chunking and retrieval', () => {
  it('chunks text and retrieves enabled relevant docs while skipping disabled docs', () => {
    const longText = 'Solar panels convert sunlight into electricity. '.repeat(25);
    const chunks = chunkText('doc-solar', 'Solar Guide', longText);
    assert.ok(chunks.length >= 2);

    const docs: KnowledgeDocument[] = [
      {
        id: 'doc-solar',
        title: 'Solar Guide',
        sourceType: 'md',
        sourceUrl: '',
        license: 'CC BY 4.0',
        addedAt: new Date().toISOString(),
        enabled: true,
        attribution: 'Test',
        charCount: longText.length,
        chunks,
      },
      {
        id: 'doc-disabled',
        title: 'Solar Secret Disabled',
        sourceType: 'txt',
        sourceUrl: '',
        license: 'Private',
        addedAt: new Date().toISOString(),
        enabled: false,
        attribution: 'Test',
        charCount: 30,
        chunks: [
          {
            id: 'd-0',
            docId: 'doc-disabled',
            docTitle: 'Solar Secret Disabled',
            text: 'Solar solar solar hidden content',
            index: 0,
          },
        ],
      },
    ];

    const hits = retrieveRelevantSnippets(docs, 'How do solar panels work?', 3);
    assert.ok(hits.length > 0);
    assert.equal(hits.every((h) => h.docId === 'doc-solar'), true);
  });
});

describe('drawing plan validation', () => {
  it('clamps points and validates hex colors', () => {
    const res = validateDrawingPlan({
      title: 'Test Box',
      strokes: [
        {
          label: 'Line',
          color: 'not-a-color',
          points: [
            [-50, 700],
            [1200, 100],
          ],
        },
      ],
    });
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.plan.strokes[0].color, '#2563EB');
      assert.deepEqual(res.plan.strokes[0].points[0], [0, 600]);
      assert.deepEqual(res.plan.strokes[0].points[1], [1000, 100]);
    }
  });

  it('rejects empty stroke lists', () => {
    assert.equal(validateDrawingPlan({ title: 'Empty', strokes: [] }).ok, false);
  });
});

describe('RemoteRelayStore security and lifecycle', () => {
  it('hashes tokens, authenticates, dispatches, reports, cancels, and revokes cleanly', () => {
    const store = new RemoteRelayStore();
    const { device, deviceToken } = store.registerDevice('Office PC');

    // Public list must not leak raw token
    assert.equal(JSON.stringify(store.listDevices()).includes(deviceToken), false);

    // Auth rejects invalid token and accepts valid Bearer token
    assert.equal(store.authenticateDevice('Bearer wrong_token_value_123'), null);
    const authed = store.authenticateDevice(`Bearer ${deviceToken}`);
    assert.ok(authed);
    assert.equal(authed.id, device.id);

    // Rejects non-allowlisted action
    const blocked = store.enqueueTask({
      deviceId: device.id,
      actionType: 'run_shell',
      payload: { cmd: 'whoami' },
      userText: 'bad',
    });
    assert.equal(blocked.ok, false);

    // Enqueues, polls, reports completion
    const enq = store.enqueueTask({
      deviceId: device.id,
      actionType: 'open_app',
      payload: { type: 'open_app', app: 'paint' },
      userText: 'Paint kholo',
    });
    assert.equal(enq.ok, true);
    if (!enq.ok) return;

    const polled = store.pollTasksForDevice(authed);
    assert.equal(polled.tasks.length, 1);
    assert.equal(polled.tasks[0].id, enq.task.id);

    const updated = store.reportTaskResult(authed, enq.task.id, {
      ok: true,
      message: 'Opened Paint',
      verifiedWindow: 'Untitled - Paint',
    });
    assert.equal(updated?.status, 'completed');
    assert.equal(updated?.verifiedWindow, 'Untitled - Paint');

    // Enqueue a second task and verify revocation cancels it and blocks auth
    const enq2 = store.enqueueTask({
      deviceId: device.id,
      actionType: 'open_app',
      payload: { type: 'open_app', app: 'chrome' },
      userText: 'Chrome kholo',
    });
    assert.equal(enq2.ok, true);
    assert.equal(store.revokeDevice(device.id), true);
    assert.equal(store.authenticateDevice(`Bearer ${deviceToken}`), null);
    if (enq2.ok) {
      const t2 = store.listTasks(device.id).find((t) => t.id === enq2.task.id);
      assert.equal(t2?.status, 'cancelled');
    }
  });

  it('stores allowed approved result files and drops disallowed MIME types', () => {
    const store = new RemoteRelayStore();
    const { device, deviceToken } = store.registerDevice('Vision Test PC');
    const authed = store.authenticateDevice(`Bearer ${deviceToken}`);
    assert.ok(authed);

    const okTask = store.enqueueTask({
      deviceId: device.id,
      actionType: 'read_screen',
      payload: { type: 'read_screen' },
      userText: 'Read screen',
    });
    assert.equal(okTask.ok, true);
    if (!okTask.ok) return;

    store.pollTasksForDevice(authed);
    const saved = store.reportTaskResult(authed, okTask.task.id, {
      ok: true,
      message: 'Captured approved screenshot',
      resultFileName: 'screen.jpg',
      resultFileMime: 'image/jpeg',
      resultFileBase64: 'YWJj',
    });
    assert.equal(saved?.resultFileName, 'screen.jpg');
    assert.equal(saved?.resultFileMime, 'image/jpeg');
    assert.equal(saved?.resultFileBase64, 'YWJj');

    const badTask = store.enqueueTask({
      deviceId: device.id,
      actionType: 'read_screen',
      payload: { type: 'read_screen' },
      userText: 'Bad mime test',
    });
    assert.equal(badTask.ok, true);
    if (!badTask.ok) return;

    store.pollTasksForDevice(authed);
    const blocked = store.reportTaskResult(authed, badTask.task.id, {
      ok: true,
      message: 'Should drop exe',
      resultFileName: 'bad.exe',
      resultFileMime: 'application/x-msdownload',
      resultFileBase64: 'YWJj',
    });
    assert.equal(blocked?.resultFileBase64, undefined);
  });
});

describe('ZEVA AI living companion modules', async () => {
  const { ZEVA_ALL_STATES, ZEVA_SPEC } = await import('../lib/zeva-spec');
  const { detectConversationalEmotion, isControlPhrase, matchWakePhrase } = await import('../lib/zeva-emotion');
  const { clampOverlayPosition } = await import('../components/zeva/ZevaMotionController');
  const { toZevaTaskState } = await import('../lib/task-planner');

  it('defines all 20 required ZEVA robot states and wake phrases', () => {
    assert.equal(ZEVA_ALL_STATES.length, 20);
    for (const s of ['IDLE', 'SLEEPING', 'WAKE_UP', 'LISTENING', 'THINKING', 'SPEAKING', 'HAPPY', 'LAUGHING', 'EXCITED', 'CURIOUS', 'CONFUSED', 'CARING', 'SURPRISED', 'WORKING', 'SEARCHING', 'DRAWING', 'SUCCESS', 'ERROR', 'WAITING', 'GOODBYE']) {
      assert.ok(s in ZEVA_SPEC.states, `Missing state ${s}`);
    }
    assert.ok(ZEVA_SPEC.wakePhrases.includes('Hey ZEVA'));
    assert.ok(ZEVA_SPEC.wakePhrases.includes('हे ज़ेवा'));
  });

  it('matches wake phrases and extracts trailing command', () => {
    const r1 = matchWakePhrase('Hey ZEVA, Paint kholo');
    assert.equal(r1.matched, true);
    assert.equal(r1.remainderCommand, 'Paint kholo');

    const r2 = matchWakePhrase('हे ज़ेवा घर की ड्राइंग बनाओ');
    assert.equal(r2.matched, true);
    assert.equal(r2.remainderCommand, 'घर की ड्राइंग बनाओ');

    assert.equal(matchWakePhrase('What is the weather today?').matched, false);
    assert.equal(isControlPhrase('ruko'), 'stop');
    assert.equal(isControlPhrase('so jao'), 'sleep');
  });

  it('estimates conversational emotion conservatively and clamps overlay bounds', () => {
    const e1 = detectConversationalEmotion('Thank you so much, awesome job!');
    assert.equal(e1.confidence, 'estimate');
    assert.ok(['happy', 'excited'].includes(e1.emotion));

    const clamped = clampOverlayPosition({ x: -100, y: 2000 }, { width: 180, height: 180 }, { width: 1280, height: 720 }, 12);
    assert.equal(clamped.x, 12);
    assert.equal(clamped.y, 528);

    const plan = buildLocalFallbackPlan('Paint kholo', 'open_app', 'Paint');
    assert.equal(toZevaTaskState(plan), 'WAITING_FOR_APPROVAL');
    assert.equal(toZevaTaskState(null), 'CREATED');
  });
});

describe('ZEVA v3.0 upgrades: activities, controls, relay events, and providers', async () => {
  const { isControlPhrase, parseActivityCommand, getComplexTaskAck } = await import('../lib/zeva-emotion');
  const { resolveTaskRoute, DEFAULT_TASK_ROUTING, AI_PROVIDER_DEFINITIONS } = await import('../lib/ai-providers');
  const { ZEVA_SPEC } = await import('../lib/zeva-spec');

  it('recognizes expanded Hindi/Hinglish/English control phrases', () => {
    assert.equal(isControlPhrase('ZEVA ruk jao'), 'stop');
    assert.equal(isControlPhrase('chup ho jao'), 'stop');
    assert.equal(isControlPhrase('wait'), 'wait');
    assert.equal(isControlPhrase('resume'), 'resume');
    assert.equal(isControlPhrase('ZEVA stop'), 'stop');
    assert.ok(getComplexTaskAck('hi').length > 0);
  });

  it('parses natural robot trick/activity commands in Hindi, Hinglish, and English', () => {
    assert.equal(parseActivityCommand('ZEVA dance karo'), 'dance');
    assert.equal(parseActivityCommand('kuch funny karo'), 'funny_face');
    assert.equal(parseActivityCommand('hawa mein ghoomo'), 'hover_around');
    assert.equal(parseActivityCommand('mere paas aao'), 'return_home');
    assert.equal(parseActivityCommand('celebrate karo'), 'celebrate');
    assert.equal(parseActivityCommand('so jao'), 'sleep');
    assert.equal(parseActivityCommand('Explain quantum computing in detail'), null);
    assert.ok('energetic' in ZEVA_SPEC.movementModes);
  });

  it('records deduplicated timestamped task timeline events in RemoteRelayStore', () => {
    const store = new RemoteRelayStore();
    const { device, deviceToken } = store.registerDevice('Timeline PC');
    const authed = store.authenticateDevice(`Bearer ${deviceToken}`);
    assert.ok(authed);

    const enq = store.enqueueTask({
      deviceId: device.id,
      actionType: 'open_app',
      payload: { type: 'open_app', app: 'notepad' },
      userText: 'Notepad kholo',
    });
    assert.equal(enq.ok, true);
    if (!enq.ok) return;

    store.pollTasksForDevice(authed);
    store.reportTaskResult(authed, enq.task.id, { status: 'running', message: 'Launching Notepad' });
    store.reportTaskResult(authed, enq.task.id, { status: 'running', message: 'Launching Notepad' });
    store.reportTaskResult(authed, enq.task.id, { ok: true, message: 'Opened Notepad' });

    const finalTask = store.listTasks(device.id)[0];
    assert.equal(finalTask.status, 'completed');
    assert.equal(finalTask.events.length, 4); // queued, dispatched, running (deduped), completed
  });

  it('routes tasks cleanly to configured primary or fallback provider', () => {
    const mockProviders = AI_PROVIDER_DEFINITIONS.map((d) => ({
      ...d,
      configured: d.id === 'gemini',
      runtimeActive: d.id === 'gemini',
    }));
    const route = resolveTaskRoute('coding', DEFAULT_TASK_ROUTING, mockProviders);
    assert.equal(route.provider, 'gemini');
    assert.equal(route.ready, true);
  });
});

describe('Milestone 2 voice pipeline helpers (TTS cache, chunking, wake speed)', async () => {
  const { TtsPhraseCache, splitIntoSpeechChunks } = await import('../lib/tts-cache');
  const { matchWakePhrase } = await import('../lib/zeva-emotion');

  it('caches short spoken phrases with LRU eviction and TTL expiration', () => {
    const cache = new TtsPhraseCache(2, 5000);
    const k1 = TtsPhraseCache.buildKey({
      text: 'जी, मैं सुन रही हूँ!',
      language: 'hi-IN',
      voice: 'Kore',
      style: 'Friendly',
      emotion: 'neutral',
      speechRate: 1,
    });
    const k2 = TtsPhraseCache.buildKey({
      text: 'हाँ, मैं देखती हूँ।',
      language: 'hi-IN',
      voice: 'Kore',
      style: 'Friendly',
      emotion: 'neutral',
      speechRate: 1,
    });
    const k3 = TtsPhraseCache.buildKey({
      text: 'ठीक है!',
      language: 'hi-IN',
      voice: 'Kore',
      style: 'Friendly',
      emotion: 'neutral',
      speechRate: 1,
    });

    assert.equal(cache.set(k1, 'जी, मैं सुन रही हूँ!', { audioBase64: 'AAA', mimeType: 'audio/wav', voice: 'Kore' }, 1000), true);
    assert.equal(cache.set(k2, 'हाँ, मैं देखती हूँ।', { audioBase64: 'BBB', mimeType: 'audio/wav', voice: 'Kore' }, 1000), true);
    // Access k1 so k2 becomes least-recently-used
    assert.equal(cache.get(k1, 1500)?.audioBase64, 'AAA');
    assert.equal(cache.set(k3, 'ठीक है!', { audioBase64: 'CCC', mimeType: 'audio/wav', voice: 'Kore' }, 1600), true);
    assert.equal(cache.get(k2, 1700), null);
    assert.equal(cache.get(k1, 1700)?.audioBase64, 'AAA');
    // Expired after TTL
    assert.equal(cache.get(k1, 7000), null);
    // Oversized replies are not cached
    const longText = 'a'.repeat(240);
    assert.equal(cache.set('long', longText, { audioBase64: 'DDD', mimeType: 'audio/wav', voice: 'Kore' }, 1000), false);
  });

  it('splits long Hindi/English replies cleanly on sentence boundaries for faster first audio', () => {
    const text =
      'नमस्ते! मैं ज़ेवा हूँ। आज हम एक शानदार हाउस ड्राइंग बनाएंगे और साथ में रंग भी भरेंगे। क्या मैं अभी Paint खोलूँ? बताइए।';
    const chunks = splitIntoSpeechChunks(text, 70);
    assert.ok(chunks.length >= 2);
    assert.ok(chunks[0].length <= 75);
  });

  it('matches wake phrases well within the 100-300ms target budget', () => {
    const samples = [
      'Hey ZEVA, Paint kholo',
      'Hello ZEVA',
      'हे ज़ेवा',
      'ज़ेवा घर बनाओ',
      'just normal conversation',
    ];
    const t0 = performance.now();
    for (let i = 0; i < 200; i += 1) {
      matchWakePhrase(samples[i % samples.length]);
    }
    const avgMs = (performance.now() - t0) / 200;
    assert.ok(avgMs < 2, `Wake matcher avg too slow: ${avgMs.toFixed(3)} ms`);
  });
});

describe('Intelligent workflows, multi-model routing, and real-time sync', async () => {
  const {
    sanitizeTaskRouting,
    validateProviderBaseUrl,
    resolveTaskRoute,
    AI_PROVIDER_DEFINITIONS,
    DEFAULT_TASK_ROUTING,
  } = await import('../lib/ai-providers');
  const {
    pushSyncedConversation,
    pushSyncedEvent,
    getRemoteSyncSnapshot,
  } = await import('../lib/remote-relay');

  it('sanitizes task routing allowlists and strips invalid model chars', () => {
    const cleaned = sanitizeTaskRouting([
      {
        task: 'coding',
        primaryProvider: 'anthropic',
        fallbackProvider: 'evil_provider',
        selectedModel: 'claude-sonnet-4;rm -rf /',
        extraSecret: 'SHOULD_NOT_PERSIST',
      },
    ]);
    const coding = cleaned.find((r) => r.task === 'coding');
    assert.ok(coding);
    assert.equal(coding.primaryProvider, 'anthropic');
    assert.equal(coding.fallbackProvider, 'anthropic');
    assert.equal(coding.selectedModel, 'claude-sonnet-4rm-rf/');
    assert.equal('extraSecret' in coding, false);
  });

  it('blocks unsafe provider URLs and allows loopback only when permitted', () => {
    assert.equal(validateProviderBaseUrl('https://api.openai.com/v1').ok, true);
    assert.equal(validateProviderBaseUrl('http://169.254.169.254/latest').ok, false);
    assert.equal(validateProviderBaseUrl('https://metadata.google.internal/v1').ok, false);
    assert.equal(validateProviderBaseUrl('https://user:pass@api.example.com/v1').ok, false);
    assert.equal(validateProviderBaseUrl('http://127.0.0.1:11434', false).ok, false);
    assert.equal(validateProviderBaseUrl('http://127.0.0.1:11434', true).ok, true);
  });

  it('returns selected model when routing to configured provider', () => {
    const providers = AI_PROVIDER_DEFINITIONS.map((d) => ({
      ...d,
      configured: d.id === 'openai' || d.id === 'gemini',
      runtimeActive: d.id === 'openai' || d.id === 'gemini',
    }));
    const customRouting = sanitizeTaskRouting([
      { task: 'reasoning', primaryProvider: 'openai', fallbackProvider: 'gemini', selectedModel: 'gpt-4.1-mini' },
    ]);
    const route = resolveTaskRoute('reasoning', customRouting, providers);
    assert.equal(route.provider, 'openai');
    assert.equal(route.model, 'gpt-4.1-mini');
    assert.equal(route.usedFallback, false);

    // Fallback when primary is unconfigured
    const onlyGemini = AI_PROVIDER_DEFINITIONS.map((d) => ({
      ...d,
      configured: d.id === 'gemini',
      runtimeActive: d.id === 'gemini',
    }));
    const fbRoute = resolveTaskRoute('reasoning', customRouting, onlyGemini);
    assert.equal(fbRoute.provider, 'gemini');
    assert.equal(fbRoute.usedFallback, true);
    assert.equal(fbRoute.ready, true);
    assert.ok(DEFAULT_TASK_ROUTING.length >= 8);
  });

  it('redacts secrets in synced conversations/events and builds live snapshot', () => {
    const fakeKey = 'AIza' + 'SyTESTSECRETKEY1234567890abcdef';
    const fakeOpenAI = 'sk-' + 'testsecretkeyvalue1234567890abcd';
    const fakeRelay = 'maia_' + '1234567890abcdefghijklmn';
    const msg = pushSyncedConversation({
      deviceId: 'dev_test',
      deviceName: 'Test PC',
      role: 'user',
      text: `Leak ${fakeKey} and ${fakeOpenAI} and ${fakeRelay}`,
    });
    assert.equal(msg.text.includes('AIzaSy'), false);
    assert.equal(msg.text.includes('sk-test'), false);
    assert.equal(msg.text.includes('maia_12345'), false);
    assert.equal(msg.text.includes('[REDACTED]'), true);

    const evt = pushSyncedEvent({
      deviceId: 'dev_test',
      deviceName: 'Test PC',
      kind: 'workflow',
      severity: 'warning',
      title: 'Flow Paused',
      detail: `Token ${fakeRelay}`,
    });
    assert.equal(evt.detail.includes('[REDACTED]'), true);

    const snap = getRemoteSyncSnapshot(new RemoteRelayStore());
    assert.ok(snap.conversations.some((c) => c.id === msg.id));
    assert.ok(snap.events.some((e) => e.id === evt.id));
    assert.ok(Boolean(snap.serverTime));
  });
});

describe('Fast-path command routing and fast model defaults', async () => {
  const { tryInstantCommandPlan } = await import('../lib/fast-command-router');
  const { getConfiguredModels } = await import('../lib/model-config');

  it('defaults fastTextModel to gemini-3.5-flash-lite', () => {
    const models = getConfiguredModels();
    assert.equal(models.fastTextModel, 'gemini-3.5-flash-lite');
  });

  it('matches instant greetings, app launches, paint drawings, screen read, and video opens', () => {
    const hi = tryInstantCommandPlan('Namaste', 'hi-IN');
    assert.equal(hi?.action_type, 'answer_question');
    assert.ok((hi?.response_hi || '').length > 0);

    const gu = tryInstantCommandPlan('kem cho', 'gu-IN');
    assert.equal(gu?.action_type, 'answer_question');

    const paint = tryInstantCommandPlan('Paint kholo', 'hi-IN');
    assert.equal(paint?.action_type, 'open_app');
    assert.equal(paint?.target_app, 'paint');

    const draw = tryInstantCommandPlan('Paint mein ghar banao', 'hi-IN');
    assert.equal(draw?.action_type, 'paint_draw');
    assert.equal(draw?.draw_shape, 'house_scene');

    const screen = tryInstantCommandPlan('screen dekho', 'hi-IN');
    assert.equal(screen?.action_type, 'read_screen');

    const video = tryInstantCommandPlan('downloads video open karo', 'hi-IN');
    assert.equal(video?.action_type, 'open_downloads_video');
  });

  it('returns null for real questions and multi-step requests so Gemini handles them', () => {
    assert.equal(tryInstantCommandPlan('What is photosynthesis?', 'en-US'), null);
    assert.equal(tryInstantCommandPlan('Chrome kaise update karein?', 'hi-IN'), null);
    assert.equal(
      tryInstantCommandPlan('Open Paint and explain color theory in detail', 'en-US'),
      null
    );
  });
});
