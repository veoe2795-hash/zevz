'use client';

import { useEffect } from 'react';

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('ZEVA UI error boundary caught:', error);
  }, [error]);

  const msg = error?.message || '';
  const isRateLimit = /rate|429|exceeded|quota/i.test(msg);

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#040712] text-[#F1F5FF] p-6">
      <div className="w-full max-w-md rounded-2xl border border-cyan-500/25 bg-[#0a1126] p-6 text-center shadow-2xl">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-300 text-xl font-bold">
          Z
        </div>
        <h1 className="text-lg font-semibold text-white">
          {isRateLimit ? 'Too many requests right now' : 'ZEVA hit a temporary glitch'}
        </h1>
        <p className="mt-2 text-sm text-[#9bb0d6]">
          {isRateLimit
            ? 'Thodi der rukkar dobara try karein — server ya preview proxy par temporary rate limit laga hai.'
            : 'Screen reload karne se yeh problem theek ho sakti hai.'}
        </p>
        {msg && (
          <p className="mt-3 rounded-lg bg-black/30 px-3 py-2 text-xs font-mono text-rose-300 break-words">
            {msg.slice(0, 180)}
          </p>
        )}
        <div className="mt-5 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="rounded-lg bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-cyan-400 transition"
          >
            Try Again
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-lg border border-white/15 bg-white/5 px-4 py-2 text-sm font-medium text-[#F1F5FF] hover:bg-white/10 transition"
          >
            Reload Page
          </button>
        </div>
      </div>
    </div>
  );
}
