import { NextRequest, NextResponse } from 'next/server';
import Anthropic from '@anthropic-ai/sdk';

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

export async function POST(req: NextRequest) {
  const { sentences } = await req.json();
  if (!sentences || !Array.isArray(sentences))
    return NextResponse.json({ error: 'sentences required' }, { status: 400 });

  if (!process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY.startsWith('sk-ant-...')) {
    return NextResponse.json({ translations: sentences.map(() => '') });
  }

  try {
    const prompt = sentences.map((s: string, i: number) => `${i + 1}. ${s}`).join('\n');
    const msg = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 2048,
      messages: [{
        role: 'user',
        content: `Traduza as frases japonesas abaixo para português brasileiro. Responda APENAS com as traduções numeradas, sem comentários.\n\n${prompt}`,
      }],
    });

    const text = msg.content[0].type === 'text' ? msg.content[0].text : '';
    const lines = text.split('\n').filter(l => l.trim());
    const translations = lines.map(l => l.replace(/^\d+\.\s*/, '').trim());
    return NextResponse.json({ translations });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
