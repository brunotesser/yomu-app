import { NextRequest, NextResponse } from 'next/server';
import { tokenize, splitSentences } from '@/lib/tokenize';
import type { Book, Sentence } from '@/lib/storage';

const hasAnthropicKey =
  !!process.env.ANTHROPIC_API_KEY &&
  !process.env.ANTHROPIC_API_KEY.startsWith('sk-ant-...');

export async function POST(req: NextRequest) {
  const { text, title } = await req.json();
  if (!text) return NextResponse.json({ error: 'text required' }, { status: 400 });

  const sentenceTexts = splitSentences(text);

  const sentencesWithTokens = await Promise.all(
    sentenceTexts.map(async (jp) => {
      const tokens = await tokenize(jp);
      return { jp, tokens };
    })
  );

  // Tradução online apenas se a key estiver configurada; caso contrário, offline puro
  let translations: string[] = sentenceTexts.map(() => '');
  if (hasAnthropicKey) {
    try {
      const res = await fetch(`${req.nextUrl.origin}/api/translate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sentences: sentenceTexts }),
      });
      if (res.ok) {
        const data = await res.json();
        translations = data.translations ?? translations;
      }
    } catch {}
  }

  const book: Book = {
    id: `book-${Date.now()}`,
    title: title ?? sentenceTexts[0]?.slice(0, 20) ?? '新しい本',
    createdAt: Date.now(),
    sentences: sentencesWithTokens.map(({ jp, tokens }, i): Sentence => ({
      id: `s-${Date.now()}-${i}`,
      japanese: jp,
      translation: translations[i] ?? '',
      tokens,
    })),
  };

  return NextResponse.json(book);
}
