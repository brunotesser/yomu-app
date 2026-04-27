# public/audio — Arquivos de Áudio do Yomu

Contém os MP3s e timing JSONs das frases. O app detecta automaticamente:
- Se o MP3 existir → usa áudio + karaokê sincronizado
- Se não existir → cai para Web Speech TTS (sem karaokê)

---

## Como gerar (padrão obrigatório)

```bash
# Na raiz do projeto:
python3 scripts/gen_audio.py
```

Ver [RULES.md](../../../../RULES.md) para todas as regras de geração.

---

## Arquivos do livro padrão — 高校最後の日

| MP3 | Timing | Frase |
|-----|--------|-------|
| sentence-01.mp3 | sentence-01.timing.json | 高校二年生の最後の日、桜の花びらが風に舞っていた。 |
| sentence-02.mp3 | sentence-02.timing.json | 教室の窓から見える景色は、いつもと変わらなかった。 |
| sentence-03.mp3 | sentence-03.timing.json | でも、今日だけは何かが違う気がした。 |
| sentence-04.mp3 | sentence-04.timing.json | 隣の席の田中は、黙ってノートを閉じた。 |
| sentence-05.mp3 | sentence-05.timing.json | 「また来年も頑張ろう」とは、誰も言わなかった。 |
| sentence-06.mp3 | sentence-06.timing.json | 放課後、私は一人で昇降口に立ち、靴を履き替えた。 |
| sentence-07.mp3 | sentence-07.timing.json | 明日から、全部が変わる。それが怖くて、少しだけ楽しみだった。 |

---

## Especificações técnicas (gerado pelo script)

| Parâmetro | Valor |
|-----------|-------|
| Serviço | ElevenLabs with-timestamps |
| Modelo | `eleven_v3` |
| Voice ID | `3JDquces8E8bkmvbh6Bc` |
| Formato MP3 | ~128kbps, sem silêncio extra |
| hlen | calculado por morae (automático) |
| Offset karaokê | +100ms padrão no frontend |

## Formato do timing JSON

```json
[
  { "surface": "高校",   "start": 0.000, "end": 0.480 },
  { "surface": "二年生", "start": 0.480, "end": 1.320 },
  { "surface": "の",     "start": 1.320, "end": 1.680 }
]
```

Tokens na mesma ordem do texto, excluindo pontuação (記号).

---

## Adicionando novos livros

1. Crie `meu_livro.json` seguindo o formato em RULES.md
2. Rode `python3 scripts/gen_audio.py meu_livro.json`
3. Os arquivos serão gerados aqui automaticamente
