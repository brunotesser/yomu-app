import { NextRequest, NextResponse } from 'next/server';

type Token = { surface: string; reading: string; pos: string };
type Example = { japanese: string; translation: string; tokens: Token[] };

function kata2hira(str: string): string {
  return str.replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

async function tokenizeSentence(text: string): Promise<Token[]> {
  return new Promise((resolve) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const kuromoji = require('kuromoji');
    kuromoji.builder({ dicPath: 'node_modules/kuromoji/dict' }).build((err: Error | null, tokenizer: any) => {
      if (err) { resolve([]); return; }
      const tokens = tokenizer.tokenize(text).map((t: any) => ({
        surface: t.surface_form as string,
        reading: t.reading && t.reading !== '*' ? kata2hira(t.reading) : t.surface_form,
        pos: t.pos as string,
      }));
      resolve(tokens);
    });
  });
}

async function translateBatch(sentences: string[]): Promise<string[]> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey || sentences.length === 0) return sentences.map(() => '');
  try {
    const prompt = `Traduza as frases japonesas abaixo para português brasileiro. Responda APENAS as traduções, uma por linha, mesma ordem.\n\n${sentences.map((s, i) => `${i + 1}. ${s}`).join('\n')}`;
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 600,
        messages: [{ role: 'user', content: prompt }],
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return sentences.map(() => '');
    const data = await res.json();
    return (data.content?.[0]?.text ?? '')
      .split('\n')
      .map((l: string) => l.replace(/^\d+\.\s*/, '').trim())
      .filter((l: string) => l);
  } catch {
    return sentences.map(() => '');
  }
}

export async function GET(req: NextRequest) {
  const word = req.nextUrl.searchParams.get('word');
  if (!word) return NextResponse.json({ examples: [] });

  try {
    const res = await fetch(
      `https://tatoeba.org/en/api_v0/search?from=jpn&query=${encodeURIComponent(word)}&limit=4`,
      { headers: { 'Accept': 'application/json' }, signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) return NextResponse.json({ examples: [] });
    const data = await res.json();
    const sentences: string[] = (data.results ?? []).slice(0, 3).map((r: any) => r.text as string);

    if (sentences.length === 0) return NextResponse.json({ examples: [] });

    // Tokeniza e traduz em paralelo
    const [tokenized, translations] = await Promise.all([
      Promise.all(sentences.map(tokenizeSentence)),
      translateBatch(sentences),
    ]);

    const examples: Example[] = sentences.map((japanese, i) => ({
      japanese,
      translation: translations[i] ?? '',
      tokens: tokenized[i] ?? [],
    }));

    return NextResponse.json(
      { examples },
      { headers: { 'Cache-Control': 'public, max-age=86400' } }
    );
  } catch {
    return NextResponse.json({ examples: [] });
  }
}
