'use client';

import { useState } from 'react';
import { FileText, Download, Globe, ExternalLink, ShieldCheck, Send } from 'lucide-react';
import type { UILanguage } from '@/lib/i18n';

interface DocumentStudioProps {
  uiLanguage: UILanguage;
  heading: string;
  companionReady: boolean;
  onSendToWindows: (filename: string, content: string) => void;
}

export function DocumentStudioPanel({
  uiLanguage,
  heading,
  companionReady,
  onSendToWindows,
}: DocumentStudioProps) {
  const [prompt, setPrompt] = useState('');
  const [format, setFormat] = useState<'article_md' | 'document_txt' | 'table_csv' | 'chart_svg'>(
    'article_md'
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [generated, setGenerated] = useState<{
    filename: string;
    mimeType: string;
    content: string;
    format: string;
  } | null>(null);

  const handleGenerate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim()) return;
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/documents/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: prompt.trim(), format, language: uiLanguage }),
      });
      const data = (await res.json()) as {
        filename?: string;
        mimeType?: string;
        content?: string;
        error?: string;
      };
      if (!res.ok || !data.content || !data.filename) {
        throw new Error(data.error || 'Could not generate file.');
      }
      setGenerated({
        filename: data.filename,
        mimeType: data.mimeType || 'text/plain',
        content: data.content,
        format,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Generation failed.');
    } finally {
      setLoading(false);
    }
  };

  const downloadFile = () => {
    if (!generated) return;
    const blob = new Blob([generated.content], { type: generated.mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = generated.filename;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section className="rounded-2xl border border-[#182947] bg-[#081226] p-5 space-y-4">
      <div className="flex items-center gap-2 text-[#F1F5FF]">
        <FileText className="w-4 h-4 text-sky-400" />
        <h2 className="text-sm font-semibold">{heading}</h2>
      </div>

      <form onSubmit={handleGenerate} className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-[1fr_160px_auto] gap-2">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. Monthly budget table, Solar energy article, Sales chart..."
            className="px-3 py-2 text-xs rounded-lg bg-[#050B18] border border-[#1E335A] text-[#E8EEFC] placeholder:text-[#6379A3]"
          />
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value as typeof format)}
            className="px-3 py-2 text-xs rounded-lg bg-[#050B18] border border-[#1E335A] text-[#E8EEFC]"
          >
            <option value="article_md">Article (.md)</option>
            <option value="document_txt">Document (.txt)</option>
            <option value="table_csv">Table (.csv)</option>
            <option value="chart_svg">Chart (.svg)</option>
          </select>
          <button
            type="submit"
            disabled={loading || !prompt.trim()}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            {loading ? 'Creating...' : 'Create'}
          </button>
        </div>
      </form>

      {error && <p className="text-xs text-red-400">{error}</p>}

      {generated && (
        <div className="space-y-3 pt-2 border-t border-[#14233F]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-xs text-sky-300">{generated.filename}</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={downloadFile}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg border border-[#223963] text-[#CFE0FF] hover:bg-[#10203E] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </button>
              <button
                type="button"
                disabled={!companionReady}
                onClick={() => onSendToWindows(generated.filename, generated.content)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg bg-[#12264B] hover:bg-[#2563EB] disabled:opacity-45 text-white cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                Save to PC Folder
              </button>
            </div>
          </div>
          {generated.format === 'chart_svg' ? (
            <div className="rounded-lg overflow-hidden border border-[#1A2D52] bg-[#081226] p-2">
              {/* Safe img data URI rendering prevents script execution */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(generated.content)}`}
                alt="Generated chart preview"
                className="w-full h-auto rounded"
              />
            </div>
          ) : (
            <pre className="max-h-48 overflow-auto rounded-lg bg-[#050B18] border border-[#1A2D52] p-3 text-xs text-[#CFE0FF] whitespace-pre-wrap">
              {generated.content}
            </pre>
          )}
        </div>
      )}
    </section>
  );
}

interface BrowserAssistProps {
  heading: string;
  onRequestOpenOfficial: (url: string, label: string) => void;
}

interface FormFieldGuide {
  label: string;
  what_to_enter_hi: string;
  sensitive: boolean;
  required: boolean;
}

export function BrowserAssistPanel({ heading, onRequestOpenOfficial }: BrowserAssistProps) {
  const [pageText, setPageText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [guide, setGuide] = useState<{
    page_summary_hi: string;
    page_summary_en: string;
    fields: FormFieldGuide[];
    safety_note: string;
  } | null>(null);

  const handleAnalyze = async () => {
    if (!pageText.trim()) return;
    setError('');
    setLoading(true);
    try {
      const res = await fetch('/api/agent/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'browser_form', text: pageText.trim() }),
      });
      const data = (await res.json()) as typeof guide & { error?: string };
      if (!res.ok || !data.page_summary_hi) {
        throw new Error(data.error || 'Could not analyze form labels.');
      }
      setGuide(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[#182947] bg-[#081226] p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[#F1F5FF]">
          <Globe className="w-4 h-4 text-sky-400" />
          <h2 className="text-sm font-semibold">{heading}</h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onRequestOpenOfficial('https://accounts.google.com/signup', 'Official Google Account Signup')
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md border border-[#223963] text-sky-300 hover:bg-[#10203E] cursor-pointer"
          >
            Gmail Signup <ExternalLink className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() =>
              onRequestOpenOfficial('https://www.youtube.com/account', 'Official YouTube Account Page')
            }
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md border border-[#223963] text-sky-300 hover:bg-[#10203E] cursor-pointer"
          >
            YouTube Channel <ExternalLink className="w-3 h-3" />
          </button>
        </div>
      </div>

      <p className="text-xs text-[#8FA3C8] flex items-start gap-2">
        <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
        <span>
          Paste visible form labels (never paste passwords or OTPs). I explain required fields in
          simple Hindi and never bypass CAPTCHA, verification, or consent.
        </span>
      </p>

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={pageText}
          onChange={(e) => setPageText(e.target.value)}
          placeholder="Paste visible page text or form labels (e.g. First Name, Date of Birth, Recovery Email)..."
          className="flex-1 min-w-0 px-3 py-2 text-xs rounded-lg bg-[#050B18] border border-[#1E335A] text-[#E8EEFC] placeholder:text-[#6379A3]"
        />
        <button
          type="button"
          disabled={loading || !pageText.trim()}
          onClick={() => void handleAnalyze()}
          className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#12264B] hover:bg-[#2563EB] disabled:opacity-50 text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          {loading ? 'Reading...' : 'Explain Fields'}
        </button>
      </div>

      {error && <p className="text-xs text-red-400">{error}</p>}

      {guide && (
        <div className="space-y-3 pt-2 border-t border-[#14233F] text-xs">
          <p className="text-[#E8EEFC] leading-relaxed">{guide.page_summary_hi}</p>
          <ul className="space-y-1.5">
            {guide.fields.map((f, i) => (
              <li
                key={`${f.label}-${i}`}
                className="rounded-lg bg-[#050B18] border border-[#1A2D52] px-3 py-2 flex items-start justify-between gap-3"
              >
                <div>
                  <span className="font-medium text-sky-300">{f.label}</span>
                  {f.required && <span className="ml-1.5 text-amber-300">*</span>}
                  <p className="text-[#9BB0D6] mt-0.5">{f.what_to_enter_hi}</p>
                </div>
                {f.sensitive && (
                  <span className="text-[11px] text-amber-300 shrink-0">Enter privately</span>
                )}
              </li>
            ))}
          </ul>
          <p className="text-[#7E94BB]">{guide.safety_note}</p>
        </div>
      )}
    </section>
  );
}
