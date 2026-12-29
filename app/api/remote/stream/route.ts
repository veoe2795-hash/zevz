import {
  getRemoteSyncSnapshot,
  relayEventBus,
  remoteRelay,
} from '@/lib/remote-relay';

export const dynamic = 'force-dynamic';

/**
 * Real-time Server-Sent Events (SSE) stream for live ZEVA dashboard synchronization.
 * Sends an initial snapshot immediately, pushes real updates as events arrive, and
 * emits lightweight keep-alive pings every 15 seconds.
 */
export async function GET(request: Request) {
  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;

  const stream = new ReadableStream({
    start(controller) {
      const send = (eventName: string, payload: unknown) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`)
          );
        } catch {
          // Stream closed
        }
      };

      // Emit initial honest snapshot
      send('snapshot', getRemoteSyncSnapshot(remoteRelay));

      const onUpdate = (data: unknown) => {
        send('update', data);
      };
      relayEventBus.on('update', onUpdate);

      const pingTimer = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(`: keepalive ${Date.now()}\n\n`));
        } catch {
          // Stream closed
        }
      }, 15_000);

      cleanup = () => {
        clearInterval(pingTimer);
        relayEventBus.off('update', onUpdate);
        try {
          controller.close();
        } catch {
          // Already closed
        }
      };

      request.signal.addEventListener('abort', () => {
        if (cleanup) cleanup();
      });
    },
    cancel() {
      if (cleanup) cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}
