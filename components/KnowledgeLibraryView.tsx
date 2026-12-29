'use client';

import { useRef, useState } from 'react';
import { BookOpen, Upload, Trash2, ExternalLink, Search, Plus, CheckCircle2 } from 'lucide-react';
import {
  chunkText,
  retrieveRelevantSnippets,
  type KnowledgeDocument,
} from '@/lib/knowledge';

interface KnowledgeLibraryViewProps {
  documents: KnowledgeDocument[];
  onChange: (next: KnowledgeDocument[]) => void;
}

export function KnowledgeLibraryView({ documents, onChange }: KnowledgeLibraryViewProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [title, setTitle] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [license, setLicense] = useState('User-provided / Private');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Open-source resource quick add form
  const [showAddOpen, setShowAddOpen] = useState(false);
  const [openTitle, setOpenTitle] = useState('');
  const [openUrl, setOpenUrl] = useState('');
  const [openLicense, setOpenLicense] = useState('CC BY-SA 4.0');
  const [openSummary, setOpenSummary] = useState('');

  const handleUpload = async (file: File) => {
    setError('');
    setNotice('');
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (title.trim()) fd.append('title', title.trim());
      if (sourceUrl.trim()) fd.append('sourceUrl', sourceUrl.trim());
      fd.append('license', license.trim() || 'User-provided / Private');

      const res = await fetch('/api/knowledge/ingest', { method: 'POST', body: fd });
      const data = (await res.json().catch(() => ({}))) as {
        document?: KnowledgeDocument;
        error?: string;
        note?: string;
      };
      if (!res.ok || !data.document) {
        throw new Error(data.error || `Upload failed (HTTP ${res.status}).`);
      }

      onChange([data.document, ...documents]);
      setTitle('');
      setSourceUrl('');
      setNotice(`Added "${data.document.title}" (${data.document.chunks.length} chunks).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to index document.');
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleAddOpenResource = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!openTitle.trim() || !openSummary.trim()) {
      setError('Enter both a title and concise licensed reference text.');
      return;
    }
    const safeUrl = openUrl.trim();
    if (safeUrl && !safeUrl.startsWith('https://') && !safeUrl.startsWith('http://')) {
      setError('Source URL must start with https:// or http://');
      return;
    }
    const docId = `open_${Date.now()}`;
    const doc: KnowledgeDocument = {
      id: docId,
      title: openTitle.trim().slice(0, 120),
      sourceType: 'open_resource',
      sourceUrl: safeUrl,
      license: openLicense.trim() || 'Open Educational Resource',
      addedAt: new Date().toISOString(),
      enabled: true,
      attribution: safeUrl ? `${openTitle.trim()} — ${safeUrl}` : openTitle.trim(),
      charCount: openSummary.trim().length,
      chunks: chunkText(docId, openTitle.trim(), openSummary.trim()),
    };
    onChange([doc, ...documents]);
    setOpenTitle('');
    setOpenUrl('');
    setOpenSummary('');
    setShowAddOpen(false);
    setNotice(`Added licensed reference "${doc.title}".`);
  };

  const toggleDoc = (id: string) => {
    onChange(documents.map((d) => (d.id === id ? { ...d, enabled: !d.enabled } : d)));
  };

  const deleteDoc = (id: string) => {
    onChange(documents.filter((d) => d.id !== id));
  };

  const matches = searchQuery.trim()
    ? retrieveRelevantSnippets(documents, searchQuery, 4)
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#182947] pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-[#F1F5FF]">
            Knowledge Library
          </h1>
          <p className="mt-1.5 text-sm text-[#8FA3C8] max-w-2xl">
            Add your own PDF, TXT, or Markdown notes and legally reusable open-source educational
            references. Relevant snippets are retrieved at question time — this does{' '}
            <strong className="text-[#E8EEFC]">not</strong> retrain the AI model.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowAddOpen((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-[#223963] text-[#CFE0FF] hover:bg-[#10203E] whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
        >
          <Plus className="w-4 h-4" />
          Add Open Resource
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-xl px-4 py-3 bg-red-950/35 border border-red-700/40 text-sm text-red-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-xl px-4 py-3 bg-[#0A1833] border border-[#1E3A6D] text-sm text-emerald-300">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Upload Box */}
      <section className="rounded-2xl border border-[#182947] bg-[#081226] p-6 space-y-4">
        <div className="flex items-center gap-2 text-[#F1F5FF]">
          <Upload className="w-5 h-5 text-sky-400" />
          <h2 className="text-base font-semibold">Upload PDF, TXT, or Markdown</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Document title (optional)"
            className="px-3.5 py-2 text-sm rounded-lg bg-[#050B18] border border-[#1E335A] text-[#E8EEFC] placeholder:text-[#6379A3] focus:outline-none focus:border-sky-400"
          />
          <input
            type="url"
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            placeholder="Source URL (optional attribution)"
            className="px-3.5 py-2 text-sm rounded-lg bg-[#050B18] border border-[#1E335A] text-[#E8EEFC] placeholder:text-[#6379A3] focus:outline-none focus:border-sky-400"
          />
          <input
            type="text"
            value={license}
            onChange={(e) => setLicense(e.target.value)}
            placeholder="License (e.g. CC BY 4.0, Private)"
            className="px-3.5 py-2 text-sm rounded-lg bg-[#050B18] border border-[#1E335A] text-[#E8EEFC] placeholder:text-[#6379A3] focus:outline-none focus:border-sky-400"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={fileRef}
            type="file"
            accept=".pdf,.txt,.md,.markdown"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUpload(f);
            }}
            className="hidden"
            id="knowledge-file-input"
          />
          <label
            htmlFor="knowledge-file-input"
            className={`inline-flex items-center gap-2 px-4 py-2.5 text-sm font-medium rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer transition-colors ${
              uploading ? 'opacity-60 pointer-events-none' : ''
            }`}
          >
            <Upload className="w-4 h-4" />
            {uploading ? 'Extracting & Indexing...' : 'Choose Document (max 4 MB)'}
          </label>
          <span className="text-xs text-[#7E94BB]">
            Supports Hindi &amp; English PDFs (extracted via Gemini), TXT, and Markdown.
          </span>
        </div>
      </section>

      {showAddOpen && (
        <form
          onSubmit={handleAddOpenResource}
          className="rounded-2xl border border-[#1E3A6D] bg-[#0A1428] p-6 space-y-4"
        >
          <h3 className="text-base font-semibold text-[#F1F5FF]">
            Add Open-Source Educational Resource
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              type="text"
              value={openTitle}
              onChange={(e) => setOpenTitle(e.target.value)}
              placeholder="Title"
              className="px-3.5 py-2 text-sm rounded-lg bg-[#050B18] border border-[#1E335A] text-[#E8EEFC]"
            />
            <input
              type="url"
              value={openUrl}
              onChange={(e) => setOpenUrl(e.target.value)}
              placeholder="https://..."
              className="px-3.5 py-2 text-sm rounded-lg bg-[#050B18] border border-[#1E335A] text-[#E8EEFC]"
            />
            <input
              type="text"
              value={openLicense}
              onChange={(e) => setOpenLicense(e.target.value)}
              placeholder="License (e.g. CC BY-SA 4.0)"
              className="px-3.5 py-2 text-sm rounded-lg bg-[#050B18] border border-[#1E335A] text-[#E8EEFC]"
            />
          </div>
          <textarea
            rows={3}
            value={openSummary}
            onChange={(e) => setOpenSummary(e.target.value)}
            placeholder="Paste legally reusable summary or excerpt text..."
            className="w-full px-3.5 py-2 text-sm rounded-lg bg-[#050B18] border border-[#1E335A] text-[#E8EEFC]"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAddOpen(false)}
              className="px-4 py-2 text-xs rounded-lg border border-[#223963] text-[#CFE0FF] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer"
            >
              Save Reference
            </button>
          </div>
        </form>
      )}

      {/* Retrieval Tester */}
      <section className="rounded-2xl border border-[#182947] bg-[#081226] p-5 space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 text-[#7E94BB] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Test knowledge retrieval (e.g. Python PATH, passwords, MFA)..."
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-[#050B18] border border-[#1E335A] text-[#E8EEFC] placeholder:text-[#6379A3] focus:outline-none focus:border-sky-400"
          />
        </div>
        {matches.length > 0 && (
          <div className="space-y-2 pt-1">
            {matches.map((m, i) => (
              <div
                key={`${m.docId}-${i}`}
                className="rounded-lg bg-[#050B18] border border-[#1A2D52] p-3 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2 text-sky-300 font-medium">
                  <span>{m.docTitle}</span>
                  <span className="font-mono text-[#7E94BB]">score {m.score}</span>
                </div>
                <p className="text-[#CFE0FF] leading-relaxed">{m.text}</p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Sources List */}
      <section className="rounded-2xl border border-[#182947] bg-[#081226] overflow-hidden">
        <div className="px-5 py-3 border-b border-[#182947] flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#F1F5FF]">
            <BookOpen className="w-4 h-4 text-sky-400" />
            <span>Indexed Sources ({documents.length})</span>
          </div>
          <span className="text-xs text-[#7E94BB]">
            {documents.filter((d) => d.enabled).length} enabled
          </span>
        </div>

        <ul className="divide-y divide-[#14233F]">
          {documents.map((doc) => {
            const isOpen = expandedId === doc.id;
            return (
              <li key={doc.id} className="p-5 space-y-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setExpandedId(isOpen ? null : doc.id)}
                        className="text-sm font-semibold text-[#F1F5FF] hover:text-sky-300 text-left cursor-pointer"
                      >
                        {doc.title}
                      </button>
                      <span className="text-[11px] uppercase font-mono text-[#7E94BB]">
                        {doc.sourceType.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#8FA3C8]">
                      <span>License: {doc.license}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{doc.chunks.length} chunk(s)</span>
                      <span aria-hidden="true">·</span>
                      <span>{new Date(doc.addedAt).toLocaleDateString()}</span>
                      {doc.sourceUrl && (
                        <>
                          <span aria-hidden="true">·</span>
                          <a
                            href={doc.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-sky-400 hover:underline"
                          >
                            Source <ExternalLink className="w-3 h-3" />
                          </a>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleDoc(doc.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer transition-colors ${
                        doc.enabled
                          ? 'bg-emerald-950/35 border-emerald-700/50 text-emerald-300'
                          : 'bg-[#050B18] border-[#223963] text-[#8FA3C8]'
                      }`}
                    >
                      {doc.enabled ? 'Enabled' : 'Disabled'}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteDoc(doc.id)}
                      className="p-2 rounded-lg text-[#8FA3C8] hover:text-red-400 hover:bg-red-950/30 cursor-pointer"
                      aria-label={`Delete ${doc.title}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {isOpen && (
                  <div className="pt-2 space-y-2 border-t border-[#14233F]">
                    <p className="text-xs text-[#7E94BB]">Attribution: {doc.attribution}</p>
                    {doc.chunks.slice(0, 3).map((ch) => (
                      <p
                        key={ch.id}
                        className="text-xs text-[#CFE0FF] bg-[#050B18] border border-[#1A2D52] rounded-lg p-3 leading-relaxed"
                      >
                        {ch.text}
                      </p>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
