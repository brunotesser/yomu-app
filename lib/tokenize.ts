import kuromoji from 'kuromoji';
import type { Token } from './storage';

let builderReady: ReturnType<typeof kuromoji.builder> | null = null;
let tokenizerCache: kuromoji.Tokenizer<kuromoji.IpadicFeatures> | null = null;

function getTokenizer(): Promise<kuromoji.Tokenizer<kuromoji.IpadicFeatures>> {
  if (tokenizerCache) return Promise.resolve(tokenizerCache);
  return new Promise((resolve, reject) => {
    if (!builderReady) builderReady = kuromoji.builder({ dicPath: 'node_modules/kuromoji/dict' });
    builderReady.build((err, tokenizer) => {
      if (err) return reject(err);
      tokenizerCache = tokenizer;
      resolve(tokenizer);
    });
  });
}

export async function tokenize(text: string): Promise<Token[]> {
  const t = await getTokenizer();
  return t.tokenize(text).map(tk => ({
    surface: tk.surface_form,
    reading: tk.reading ? toHiragana(tk.reading) : undefined,
    pos: tk.pos,
    base: tk.basic_form !== '*' ? tk.basic_form : undefined,
  }));
}

function toHiragana(katakana: string): string {
  return katakana.replace(/[ァ-ヶ]/g, c =>
    String.fromCharCode(c.charCodeAt(0) - 0x60)
  );
}

export function splitSentences(text: string): string[] {
  return text
    .replace(/([。！？\n])/g, '$1\n')
    .split('\n')
    .map(s => s.trim())
    .filter(s => s.length > 0);
}
