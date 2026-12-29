import { NextRequest, NextResponse } from 'next/server';
import { ai } from '@/lib/gemini';
import { getConfiguredModels, withTransientRetry } from '@/lib/model-config';

type DocFormat = 'article_md' | 'document_txt' | 'table_csv' | 'chart_svg';

export async function POST(req: NextRequest) {
  if (!process.env.GEMINI_API_KEY) {
    return NextResponse.json(
      { error: 'GEMINI_API_KEY is not configured on the server.' },
      { status: 503 }
    );
  }

  let body: { prompt?: unknown; format?: unknown; language?: unknown };
  try {
    body = (await req.json()) as { prompt?: unknown; format?: unknown; language?: unknown };
  } catch {
    return NextResponse.json({ error: 'Invalid JSON request body.' }, { status: 400 });
  }

  const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
  const format: DocFormat =
    body.format === 'table_csv' || body.format === 'chart_svg' || body.format === 'document_txt'
      ? body.format
      : 'article_md';
  const lang = body.language === 'en' ? 'English' : 'Hindi (Devanagari) with clear headings';

  if (!prompt || prompt.length > 1000) {
    return NextResponse.json(
      { error: 'Please provide a topic/description between 1 and 1000 characters.' },
      { status: 400 }
    );
  }

  const { textModel } = getConfiguredModels();

  const instructionMap: Record<DocFormat, { ext: string; mime: string; rule: string }> = {
    article_md: {
      ext: 'md',
      mime: 'text/markdown',
      rule: `Write a well-structured Markdown article in ${lang} with title, overview, key sections, and bullet takeaways.`,
    },
    document_txt: {
      ext: 'txt',
      mime: 'text/plain',
      rule: `Write a clean plain-text document in ${lang} ready to open in Notepad.`,
    },
    table_csv: {
      ext: 'csv',
      mime: 'text/csv',
      rule: `Return ONLY valid CSV rows with header row and realistic structured columns (no markdown fences, no commentary). Language: ${lang}.`,
    },
    chart_svg: {
      ext: 'svg',
      mime: 'image/svg+xml',
      rule: 'Return ONLY a clean, valid standalone <svg viewBox="0 0 800 450" xmlns="http://www.w3.org/2000/svg">...</svg> bar/line chart with dark navy background (#081226), crisp blue/cyan bars (#2563EB/#38BDF8), legible white labels, axis lines, title, and numeric values. No scripts, no event handlers, no markdown fences.',
    },
  };

  const spec = instructionMap[format];

  try {
    const { result } = await withTransientRetry(() =>
      ai.interactions.create({
        model: textModel,
        input: `${spec.rule}\n\nRequest:\n${prompt}`,
        store: false,
      })
    );

    let content = (result.output_text || '').trim();
    // Strip accidental markdown code fences for csv/svg
    if (format === 'table_csv' || format === 'chart_svg') {
      content = content.replace(/^```[a-z]*\n?/i, '').replace(/```$/i, '').trim();
    }

    // Basic SVG safety guard: reject scripts or inline event handlers
    if (format === 'chart_svg') {
      if (!content.startsWith('<svg') || /<script|on\w+\s*=/i.test(content)) {
        return NextResponse.json(
          { error: 'Generated chart failed safety validation. Try again with a simpler prompt.' },
          { status: 422 }
        );
      }
    }

    const slug = prompt
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 32) || 'my_ai_agent_doc';
    const filename = `${slug}.${spec.ext}`;

    return NextResponse.json({
      ok: true,
      format,
      filename,
      mimeType: spec.mime,
      content,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 200) : 'Document generation error';
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
