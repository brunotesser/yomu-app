import { NextRequest, NextResponse } from 'next/server';

const POS_PT: Record<string, string> = {
  'Noun': 'Substantivo', 'Proper noun': 'Nome próprio',
  'Verb': 'Verbo', 'Suru verb': 'Verbo suru',
  'Godan verb': 'Verbo godan', 'Ichidan verb': 'Verbo ichidan',
  'Transitive verb': 'Transitivo', 'Intransitive verb': 'Intransitivo',
  'I-adjective': 'Adjetivo-i', 'Na-adjective': 'Adjetivo-na',
  'No-adjective': 'Adjetivo-no', 'Adverb': 'Advérbio',
  'Particle': 'Partícula', 'Auxiliary verb': 'Auxiliar',
  'Conjunction': 'Conjunção', 'Expression': 'Expressão',
  'Pronoun': 'Pronome', 'Prefix': 'Prefixo', 'Suffix': 'Sufixo',
  'Counter': 'Contador', 'Interjection': 'Interjeição',
  'Numeric': 'Numeral', 'Wikipedia definition': 'Wikipedia',
};
const JLPT_LABEL: Record<string, string> = {
  'jlpt-n5': 'N5', 'jlpt-n4': 'N4', 'jlpt-n3': 'N3', 'jlpt-n2': 'N2', 'jlpt-n1': 'N1',
};

function extractKanji(text: string): string[] {
  return [...new Set([...text].filter(c => c >= '一' && c <= '鿿'))];
}

// Usa JSON format para garantir alinhamento correto
async function translateWithClaude(texts: string[]): Promise<string[]> {
  if (!texts.length) return texts;
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return texts;
  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 500,
        messages: [{
          role: 'user',
          content: `Translate these dictionary definitions from English to Brazilian Portuguese. Be concise (max 5 words each). Return ONLY a valid JSON array with exactly ${texts.length} string(s), same order.\n\nInput: ${JSON.stringify(texts)}`,
        }],
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return texts;
    const data = await res.json();
    const raw = (data.content?.[0]?.text ?? '') as string;
    const match = raw.match(/\[[\s\S]*?\]/);
    if (!match) return texts;
    const parsed: unknown = JSON.parse(match[0]);
    if (!Array.isArray(parsed) || parsed.length !== texts.length) return texts;
    return (parsed as unknown[]).map((t, i) => typeof t === 'string' ? t : texts[i]);
  } catch {
    return texts;
  }
}

export async function GET(req: NextRequest) {
  const word = req.nextUrl.searchParams.get('word');
  if (!word) return NextResponse.json({ error: 'word required' }, { status: 400 });

  try {
    const jishoRes = await fetch(
      `https://jisho.org/api/v1/search/words?keyword=${encodeURIComponent(word)}`,
      { headers: { 'User-Agent': 'Yomu-App/1.0' }, signal: AbortSignal.timeout(5000) }
    );
    const jishoData = jishoRes.ok ? await jishoRes.json() : { data: [] };
    const rawEntries = (jishoData.data ?? []).slice(0, 3) as any[];

    // Coleta todas as definições únicas para traduzir em batch
    const allDefs: string[] = [];
    rawEntries.forEach((e: any) => {
      (e.senses ?? []).slice(0, 4).forEach((s: any) => {
        (s.english_definitions ?? []).forEach((d: string) => allDefs.push(d));
      });
    });

    const kanjiChars = extractKanji(word);

    // Traduz definições + busca kanji em paralelo
    const [translatedDefs, kanjiResults] = await Promise.all([
      translateWithClaude(allDefs),
      Promise.all(
        kanjiChars.slice(0, 4).map(async k => {
          try {
            const r = await fetch(`https://kanjiapi.dev/v1/kanji/${encodeURIComponent(k)}`, {
              signal: AbortSignal.timeout(3000),
            });
            if (!r.ok) return null;
            const d = await r.json();
            const meansPT = await translateWithClaude((d.meanings as string[])?.slice(0, 3) ?? []);
            return {
              kanji: d.kanji as string,
              meanings: meansPT,
              kun_readings: (d.kun_readings as string[])?.slice(0, 3) ?? [],
              on_readings: (d.on_readings as string[])?.slice(0, 2) ?? [],
              stroke_count: (d.stroke_count as number) ?? 0,
              grade: (d.grade as number | null) ?? null,
              jlpt: (d.jlpt as number | null) ?? null,
            };
          } catch { return null; }
        })
      ),
    ]);

    // Remonta entradas com definições traduzidas
    let defCursor = 0;
    const entries = rawEntries.map((e: any) => ({
      slug: e.slug as string,
      is_common: !!e.is_common,
      jlpt: JLPT_LABEL[e.jlpt?.[0]] ?? null,
      tags: ((e.tags ?? []) as string[]).filter(t => t.startsWith('wanikani')),
      japanese: (e.japanese ?? []).slice(0, 4) as { word?: string; reading?: string }[],
      senses: ((e.senses ?? []) as any[]).slice(0, 4).map((s: any) => ({
        definitions: ((s.english_definitions ?? []) as string[]).map(() => {
          const pt = translatedDefs[defCursor] ?? '';
          defCursor++;
          return pt;
        }),
        pos: ((s.parts_of_speech ?? []) as string[]).map(p => POS_PT[p] ?? p).filter(Boolean),
        tags: (s.tags ?? []) as string[],
        info: (s.info ?? []) as string[],
      })),
    }));

    return NextResponse.json(
      { entries, kanji: kanjiResults.filter(Boolean) },
      { headers: { 'Cache-Control': 'public, max-age=3600' } }
    );
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 502 });
  }
}
