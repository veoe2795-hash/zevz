import { NextRequest, NextResponse } from 'next/server';
import { ai } from '@/lib/gemini';
import { chunkText, type KnowledgeDocument, type KnowledgeSourceType } from '@/lib/knowledge';
import { getConfiguredModels, withTransientRetry } from '@/lib/model-config';

const MAX_BYTES = 4 * 1024 * 1024; // 4 MB limit

export async function POST(req: NextRequest) {
  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: 'Expected multipart form-data upload.' }, { status: 400 });
  }

  const file = formData.get('file');
  const titleOverride = String(formData.get('title') || '').trim();
  const sourceUrl = String(formData.get('sourceUrl') || '').trim();
  const license = String(formData.get('license') || 'User-provided / Private').trim().slice(0, 120);

  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Please select a PDF, TXT, or Markdown file.' }, { status: 400 });
  }

  if (file.size <= 0 || file.size > MAX_BYTES) {
    return NextResponse.json({ error: 'File must be between 1 byte and 4 MB.' }, { status: 400 });
  }

  const lowerName = file.name.toLowerCase();
  let sourceType: KnowledgeSourceType;
  if (lowerName.endsWith('.pdf')) sourceType = 'pdf';
  else if (lowerName.endsWith('.md') || lowerName.endsWith('.markdown')) sourceType = 'md';
  else if (lowerName.endsWith('.txt')) sourceType = 'txt';
  else {
    return NextResponse.json(
      { error: 'Only .pdf, .txt, and .md files are supported.' },
      { status: 400 }
    );
  }

  const safeUrl = (() => {
    if (!sourceUrl) return '';
    try {
      const u = new URL(sourceUrl);
      return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : '';
    } catch {
      return '';
    }
  })();

  const docTitle = (titleOverride || file.name.replace(/\.[^.]+$/, '')).slice(0, 120);
  const docId = `doc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  try {
    let extractedText = '';

    if (sourceType === 'pdf') {
      if (!process.env.GEMINI_API_KEY) {
        return NextResponse.json(
          { error: 'PDF text extraction requires GEMINI_API_KEY configured on the server.' },
          { status: 503 }
        );
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const base64 = buffer.toString('base64');
      const { textModel } = getConfiguredModels();

      const { result } = await withTransientRetry(() =>
        ai.interactions.create({
          model: textModel,
          input: [
            {
              type: 'document',
              mime_type: 'application/pdf',
              data: base64,
            },
            {
              type: 'text',
              text: 'Extract all readable text faithfully from this PDF document (preserve Hindi/Devanagari and English). Do not summarize or invent content; return plain text only.',
            },
          ],
          store: false,
        })
      );
      extractedText = result.output_text?.trim() || '';
    } else {
      extractedText = (await file.text()).trim();
    }

    if (!extractedText) {
      return NextResponse.json(
        { error: 'No readable text could be extracted from this file.' },
        { status: 422 }
      );
    }

    const chunks = chunkText(docId, docTitle, extractedText);
    const document: KnowledgeDocument = {
      id: docId,
      title: docTitle,
      sourceType,
      sourceUrl: safeUrl,
      license,
      addedAt: new Date().toISOString(),
      enabled: true,
      attribution: safeUrl ? `${docTitle} — ${safeUrl}` : `Uploaded file: ${file.name}`,
      charCount: extractedText.length,
      chunks,
    };

    return NextResponse.json({
      ok: true,
      document,
      note: 'Indexed locally for retrieval during replies. This does not retrain the AI model.',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 200) : 'Document ingestion failed';
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
