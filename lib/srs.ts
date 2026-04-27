export interface VocabEntry {
  surface: string;
  reading: string;
  meaning?: string;
  familiarity: 0 | 1 | 2 | 3;
  interval: number;
  nextReview: number;
  easeFactor: number;
  reviewCount: number;
}

export function createEntry(surface: string, reading: string, meaning?: string): VocabEntry {
  return {
    surface, reading, meaning,
    familiarity: 0,
    interval: 1,
    nextReview: Date.now(),
    easeFactor: 2.5,
    reviewCount: 0,
  };
}

export function review(card: VocabEntry, quality: 0 | 1 | 2 | 3): VocabEntry {
  let { interval, easeFactor, reviewCount } = card;
  const familiarity = quality as 0 | 1 | 2 | 3;

  if (quality < 2) {
    interval = 1;
    reviewCount = 0;
  } else {
    if (reviewCount === 0) interval = 1;
    else if (reviewCount === 1) interval = 6;
    else interval = Math.round(interval * easeFactor);
    reviewCount++;
  }

  easeFactor = Math.max(
    1.3,
    easeFactor + 0.1 - (3 - quality) * (0.08 + (3 - quality) * 0.02)
  );

  return {
    ...card,
    familiarity,
    interval,
    easeFactor,
    reviewCount,
    nextReview: Date.now() + interval * 24 * 60 * 60 * 1000,
  };
}

export function isDue(card: VocabEntry): boolean {
  return card.nextReview <= Date.now();
}
