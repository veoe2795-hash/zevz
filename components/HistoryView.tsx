'use client';

import { useState, useMemo } from 'react';
import { ExternalLink, Trash2, Search } from 'lucide-react';
import type { TaskHistoryItem } from '@/lib/agent-types';

interface HistoryViewProps {
  items: TaskHistoryItem[];
  onClear: () => void;
  onReplay: (text: string) => void;
}

type FilterKey =
  | 'all'
  | 'open_app'
  | 'paint_draw'
  | 'web_search'
  | 'answer_question'
  | 'open_downloads_video'
  | 'create_document'
  | 'browser_guide';

const STATUS_STYLE: Record<TaskHistoryItem['status'], string> = {
  completed: 'text-emerald-400',
  approved: 'text-sky-400',
  denied: 'text-amber-400',
  cancelled: 'text-slate-400',
  disconnected: 'text-amber-400',
  blocked: 'text-red-400',
  error: 'text-red-400',
};

const STATUS_TEXT: Record<TaskHistoryItem['status'], string> = {
  completed: 'Completed',
  approved: 'Sent',
  denied: 'Cancelled',
  cancelled: 'Cancelled',
  disconnected: 'Companion Offline',
  blocked: 'Blocked',
  error: 'Error',
};

export function HistoryView({ items, onClear, onReplay }: HistoryViewProps) {
  const [filter, setFilter] = useState<FilterKey>('all');
  const [query, setQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (filter !== 'all' && item.actionType !== filter) return false;
      if (!q) return true;
      return (
        item.userText.toLowerCase().includes(q) ||
        item.targetLabel.toLowerCase().includes(q) ||
        item.responseHi.toLowerCase().includes(q) ||
        item.responseEn.toLowerCase().includes(q)
      );
    });
  }, [items, filter, query]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#182947] pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F1F5FF]">
            Task History
          </h1>
          <p className="mt-1.5 text-sm text-[#8FA3C8]">
            Stored locally in this browser. Replay any previous command or clear the log anytime.
          </p>
        </div>
        {items.length > 0 && (
          <button
            type="button"
            onClick={onClear}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg border border-[#223963] text-[#C8D7F5] hover:bg-[#10203E] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
          >
            <Trash2 className="w-4 h-4" />
            Clear History
          </button>
        )}
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#081226] border border-[#182947] w-fit">
          {(
            [
              ['all', 'All'],
              ['open_app', 'Apps'],
              ['paint_draw', 'Drawings'],
              ['web_search', 'Search'],
              ['answer_question', 'Answers'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                filter === key
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#9BB0D6] hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-[#7E94BB] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search history..."
            aria-label="Search task history"
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-[#081226] border border-[#1E335A] text-[#E8EEFC] placeholder:text-[#687FA8] focus:outline-none focus:border-sky-400"
          />
        </div>
      </div>

      {/* Table / Empty State */}
      {filtered.length === 0 ? (
        <div className="rounded-xl border border-[#182947] bg-[#081226] px-6 py-16 text-center">
          <p className="text-base font-medium text-[#E8EEFC]">
            {items.length === 0 ? 'No commands recorded yet' : 'No matching history entries'}
          </p>
          <p className="mt-1.5 text-sm text-[#8FA3C8]">
            {items.length === 0
              ? 'Use the microphone or command input on the Assistant page to run your first task.'
              : 'Try clearing the search box or switching to the All filter.'}
          </p>
        </div>
      ) : (
        <div className="rounded-xl border border-[#182947] bg-[#081226] overflow-hidden">
          <div className="hidden md:grid grid-cols-[150px_1fr_140px_130px] gap-4 px-5 py-3 text-xs font-medium text-[#7E94BB] border-b border-[#182947]">
            <span>Time</span>
            <span>Command &amp; Target</span>
            <span>Status</span>
            <span className="text-right">Action</span>
          </div>

          <ul className="divide-y divide-[#14233F]">
            {filtered.map((item) => {
              const isOpen = expandedId === item.id;
              return (
                <li key={item.id} className="px-5 py-4 hover:bg-[#0B1730] transition-colors">
                  <div className="grid grid-cols-1 md:grid-cols-[150px_1fr_140px_130px] gap-2 md:gap-4 items-center">
                    <div className="font-mono text-xs tabular-nums text-[#8FA3C8]">
                      {item.timestamp}
                    </div>
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isOpen ? null : item.id)}
                        className="text-left text-sm font-medium text-[#F1F5FF] hover:text-sky-300 transition-colors cursor-pointer truncate max-w-full block"
                      >
                        {item.userText}
                      </button>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#7E94BB]">
                        <span>{item.targetLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">{item.source}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.language}</span>
                      </div>
                    </div>
                    <div className={`text-xs font-medium ${STATUS_STYLE[item.status]}`}>
                      {STATUS_TEXT[item.status]}
                    </div>
                    <div className="flex md:justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isOpen ? null : item.id)}
                        className="px-2.5 py-1 text-xs rounded-md border border-[#1E335A] text-[#9BB0D6] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {isOpen ? 'Hide' : 'Details'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onReplay(item.userText)}
                        className="px-2.5 py-1 text-xs rounded-md bg-[#12264B] hover:bg-[#2563EB] text-[#DCE8FF] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Run Again
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="mt-3 pt-3 border-t border-[#182947] space-y-2 text-sm">
                      <p className="text-[#E8EEFC] leading-relaxed">{item.responseHi}</p>
                      {item.responseEn && item.responseEn !== item.responseHi && (
                        <p className="text-xs text-[#9BB0D6]">{item.responseEn}</p>
                      )}
                      <p className="text-xs text-[#7E94BB]">Result: {item.detail}</p>
                      {item.sources && item.sources.length > 0 && (
                        <div className="pt-1 space-y-1">
                          <span className="text-xs font-medium text-[#9BB0D6]">Sources</span>
                          <div className="flex flex-wrap gap-x-4 gap-y-1">
                            {item.sources.map((src) => (
                              <a
                                key={src.url}
                                href={src.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs text-sky-400 hover:underline"
                              >
                                <span className="truncate max-w-[260px]">{src.title}</span>
                                <ExternalLink className="w-3 h-3 shrink-0" />
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
