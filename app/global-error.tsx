'use client';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const msg = error?.message || '';
  const isRateLimit = /rate|429|exceeded|quota/i.test(msg);

  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#040712',
          color: '#F1F5FF',
          fontFamily: 'system-ui, -apple-system, sans-serif',
          padding: '24px',
        }}
      >
        <div
          style={{
            width: '100%',
            maxWidth: '420px',
            borderRadius: '16px',
            border: '1px solid rgba(34, 211, 238, 0.28)',
            backgroundColor: '#0a1126',
            padding: '24px',
            textAlign: 'center',
          }}
        >
          <h1 style={{ margin: 0, fontSize: '18px', fontWeight: 600 }}>
            {isRateLimit ? 'Rate limit reached — please wait' : 'ZEVA needs a quick reload'}
          </h1>
          <p style={{ margin: '10px 0 18px', fontSize: '14px', color: '#9bb0d6', lineHeight: 1.5 }}>
            {isRateLimit
              ? 'Server par temporary rate limit aaya hai. Kuch seconds baad Reload click karein.'
              : 'Kuch seconds baad page dobara load karein.'}
          </p>
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={() => reset()}
              style={{
                background: '#06b6d4',
                color: '#020617',
                border: 'none',
                borderRadius: '8px',
                padding: '9px 16px',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Try Again
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                background: 'rgba(255,255,255,0.08)',
                color: '#F1F5FF',
                border: '1px solid rgba(255,255,255,0.18)',
                borderRadius: '8px',
                padding: '9px 16px',
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              Reload
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
