'use client';

import { motion, AnimatePresence } from 'motion/react';
import { ExternalLink, ShieldAlert, X } from 'lucide-react';
import { ALLOWED_APPS, type PendingDesktopAction } from '@/lib/agent-types';
import { DrawingPreview } from './DrawingPreview';

interface ApprovalModalProps {
  action: PendingDesktopAction | null;
  companionConnected: boolean;
  sending: boolean;
  onApprove: () => void;
  onDeny: () => void;
}

export function ApprovalModal({
  action,
  companionConnected,
  sending,
  onApprove,
  onDeny,
}: ApprovalModalProps) {
  const appLabel = action?.app
    ? ALLOWED_APPS.find((a) => a.id === action.app)?.label || action.app
    : 'Windows Companion';

  const isBrowserOpen =
    (action?.type === 'open_google_search' && !companionConnected && Boolean(action.query)) ||
    (action?.type === 'open_official_url' && Boolean(action.officialUrl));

  const actionKindLabel =
    action?.type === 'paint_draw' || action?.type === 'paint_draw_plan'
      ? 'Drawing Action'
      : action?.type === 'open_google_search'
      ? 'Browser Search'
      : action?.type === 'save_document'
      ? 'Save Document'
      : action?.type === 'open_downloads_video'
      ? 'Downloads Video'
      : action?.type === 'open_official_url'
      ? 'Official Website Link'
      : 'Application Launch';

  return (
    <AnimatePresence>
      {action && (
        <motion.div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#020612]/80 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
        >
          <motion.div
            className="w-full max-w-xl rounded-2xl bg-[#081226] border border-[#1E335A] shadow-2xl overflow-hidden"
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="approval-title"
          >
            <div className="flex items-start justify-between gap-4 px-6 pt-6 pb-4 border-b border-[#182947]">
              <div>
                <h2 id="approval-title" className="text-lg font-semibold text-[#F1F5FF]">
                  Approve Action
                </h2>
                <p className="mt-1 text-sm text-[#8FA3C8]">
                  Command: &ldquo;{action.userText}&rdquo;
                </p>
              </div>
              <button
                type="button"
                onClick={onDeny}
                disabled={sending}
                className="p-2 rounded-lg text-[#8FA3C8] hover:text-white hover:bg-[#10203E] transition-colors cursor-pointer"
                aria-label="Close approval dialog"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="px-6 py-5 space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-[#9BB0D6]">
                <span>{actionKindLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{isBrowserOpen ? 'Default Browser' : appLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{companionConnected ? 'PC Ready' : 'PC Offline'}</span>
              </div>

              <p className="text-sm text-[#E8EEFC] leading-relaxed">{action.planSummary}</p>

              {(action.type === 'paint_draw' || action.type === 'paint_draw_plan') && (
                <DrawingPreview
                  shape={action.shape || 'house_scene'}
                  customStrokes={action.customStrokes}
                  animate
                />
              )}

              {action.type === 'save_document' && action.filename && (
                <div className="rounded-lg px-4 py-3 bg-[#0C1933] border border-[#1E335A] text-sm text-[#CFE0FF]">
                  <span className="text-[#8FA3C8]">File to save in approved folder: </span>
                  <span className="font-mono">{action.filename}</span>
                </div>
              )}

              {action.type === 'open_downloads_video' && (
                <div className="rounded-lg px-4 py-3 bg-[#0C1933] border border-[#1E335A] text-sm text-[#CFE0FF]">
                  Will open your Windows <strong>Downloads</strong> folder and play{' '}
                  <strong>{action.videoName || 'the latest video file'}</strong> (.mp4/.mkv/.avi/.mov/.webm only).
                </div>
              )}

              {action.type === 'open_google_search' && action.query && (
                <div className="rounded-lg px-4 py-3 bg-[#0C1933] border border-[#1E335A] text-sm text-[#CFE0FF]">
                  <span className="text-[#8FA3C8]">Google Search query: </span>
                  <span className="font-medium">{action.query}</span>
                </div>
              )}

              {action.type === 'open_official_url' && action.officialUrl && (
                <div className="rounded-lg px-4 py-3 bg-[#0C1933] border border-[#1E335A] text-sm text-[#CFE0FF] space-y-1">
                  <p className="font-mono text-xs text-sky-300 break-all">{action.officialUrl}</p>
                  <p className="text-xs text-[#8FA3C8]">
                    You will complete verification, CAPTCHA, password entry, and consent personally on the official site.
                  </p>
                </div>
              )}

              {action.type === 'read_screen' && (
                <div className="rounded-lg px-4 py-3 bg-[#0C1933] border border-[#1E335A] text-sm text-[#CFE0FF] space-y-1">
                  <p className="font-medium">Permission-Based Screen Capture</p>
                  <p className="text-xs text-[#8FA3C8]">
                    Captures exactly 1 screenshot from your Windows Companion only after approval to
                    explain visible forms, apps, or Paint drawings. Never reads or repeats passwords
                    or OTPs.
                  </p>
                </div>
              )}

              {!companionConnected && !isBrowserOpen && (
                <div className="flex items-start gap-3 rounded-lg px-4 py-3 bg-amber-950/35 border border-amber-700/40 text-sm text-amber-200">
                  <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5 text-amber-400" />
                  <span>
                    No paired Windows Companion is connected right now. Start the desktop app and
                    connect via <strong>Devices</strong> (local or remote mode).
                  </span>
                </div>
              )}

              <p className="text-xs text-[#7E94BB]">
                Safety lock: only allowlisted actions run. No shell commands, administrator
                privileges, or private passwords/OTPs are ever accessed.
              </p>
            </div>

            <div className="flex items-center justify-end gap-3 px-6 py-4 bg-[#060E1F] border-t border-[#182947]">
              <button
                type="button"
                onClick={onDeny}
                disabled={sending}
                className="px-4 py-2.5 text-sm font-medium rounded-lg border border-[#223963] text-[#C8D7F5] hover:bg-[#10203E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Cancel
              </button>

              {isBrowserOpen ? (
                <a
                  href={
                    action.type === 'open_official_url' && action.officialUrl
                      ? action.officialUrl
                      : `https://www.google.com/search?q=${encodeURIComponent(action.query || '')}`
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={onApprove}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors whitespace-nowrap shrink-0"
                >
                  {action.type === 'open_official_url' ? 'Open Official Site' : 'Open Google Search'}
                  <ExternalLink className="w-4 h-4" />
                </a>
              ) : (
                <button
                  type="button"
                  onClick={onApprove}
                  disabled={sending || !companionConnected}
                  className="px-5 py-2.5 text-sm font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:bg-[#1B2F57] disabled:text-[#7E94BB] disabled:cursor-not-allowed text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {sending ? 'Sending...' : 'Approve & Run'}
                </button>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
