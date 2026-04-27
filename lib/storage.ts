import type { VocabEntry } from './srs';

export interface Token {
  surface: string;
  reading?: string;
  pos?: string;
  base?: string;
}

export interface AudioTiming {
  tokens: { surface: string; start: number; end: number }[];
}

export interface Sentence {
  id: string;
  japanese: string;
  translation: string;
  tokens: Token[];
  audioFile?: string;
  audioTiming?: AudioTiming;
}

export interface Book {
  id: string;
  title: string;
  sentences: Sentence[];
  createdAt: number;
}

export interface Settings {
  darkMode: boolean;
  audioSpeed: number;
  currentBookId?: string;
  currentSentenceIndex?: number;
}

export interface Stats {
  streak: number;
  lastStudyDate: string;
  totalReviews: number;
  sessionsCount: number;
}

const DB_NAME = 'yomu-db';
const DB_VERSION = 1;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = (e.target as IDBOpenDBRequest).result;
      if (!db.objectStoreNames.contains('books'))
        db.createObjectStore('books', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('vocab'))
        db.createObjectStore('vocab', { keyPath: 'surface' });
      if (!db.objectStoreNames.contains('settings'))
        db.createObjectStore('settings', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('stats'))
        db.createObjectStore('stats', { keyPath: 'key' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function get<T>(store: string, key: string): Promise<T | undefined> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).get(key);
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(req.error);
  });
}

async function put(store: string, value: unknown): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    const req = tx.objectStore(store).put(value);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

async function getAll<T>(store: string): Promise<T[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readonly');
    const req = tx.objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

async function del(store: string, key: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite');
    const req = tx.objectStore(store).delete(key);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export const storage = {
  books: {
    getAll: () => getAll<Book>('books'),
    save: (book: Book) => put('books', book),
    delete: (id: string) => del('books', id),
  },
  vocab: {
    getAll: () => getAll<VocabEntry>('vocab'),
    save: (entry: VocabEntry) => put('vocab', entry),
    get: (surface: string) => get<VocabEntry>('vocab', surface),
  },
  settings: {
    get: async (): Promise<Settings> => {
      const raw = await get<{ key: string; value: Settings }>('settings', 'main');
      return raw?.value ?? { darkMode: false, audioSpeed: 1.0 };
    },
    save: (s: Settings) => put('settings', { key: 'main', value: s }),
  },
  stats: {
    get: async (): Promise<Stats> => {
      const raw = await get<{ key: string; value: Stats }>('stats', 'main');
      return raw?.value ?? { streak: 0, lastStudyDate: '', totalReviews: 0, sessionsCount: 0 };
    },
    save: (s: Stats) => put('stats', { key: 'main', value: s }),
  },
};
