'use client';
import { useState, useRef } from 'react';
import { Upload, Type, Image, Loader2 } from 'lucide-react';
import { Button, Modal, Spinner } from './ui';
import type { Book } from '@/lib/storage';

type Tab = 'text' | 'photo';

export default function ImportSheet({
  open, onClose, onImport,
}: {
  open: boolean;
  onClose: () => void;
  onImport: (book: Book) => void;
}) {
  const [tab, setTab] = useState<Tab>('text');
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  async function handleImportText() {
    if (!text.trim()) return;
    setLoading(true); setError('');
    try {
      const res = await fetch('/api/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: text.trim(), title: title.trim() || undefined }),
      });
      if (!res.ok) throw new Error(await res.text());
      const book: Book = await res.json();
      onImport(book);
      setText(''); setTitle('');
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Erro ao importar');
    } finally {
      setLoading(false);
    }
  }

  async function handleImportPhoto(file: File) {
    setLoading(true); setError('');
    try {
      const formData = new FormData();
      formData.append('image', file);
      const ocrRes = await fetch('/api/ocr', { method: 'POST', body: formData });
      if (!ocrRes.ok) throw new Error('Erro no OCR');
      const { text: ocrText } = await ocrRes.json();

      const res = await fetch('/api/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: ocrText, title: title.trim() || 'Importado por foto' }),
      });
      if (!res.ok) throw new Error(await res.text());
      const book: Book = await res.json();
      onImport(book);
      setTitle('');
      onClose();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Erro ao processar foto');
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Importar texto">
      <div className="flex gap-2 mb-4">
        <button
          onClick={() => setTab('text')}
          className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${tab === 'text' ? 'bg-stone-800 dark:bg-stone-200 text-white dark:text-stone-900' : 'text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800'}`}
        >
          <Type className="w-3.5 h-3.5" /> Texto
        </button>
        <button
          onClick={() => setTab('photo')}
          className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${tab === 'photo' ? 'bg-stone-800 dark:bg-stone-200 text-white dark:text-stone-900' : 'text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800'}`}
        >
          <Image className="w-3.5 h-3.5" /> Foto
        </button>
      </div>

      <div className="flex flex-col gap-3">
        <input
          type="text"
          placeholder="Título (opcional)"
          value={title}
          onChange={e => setTitle(e.target.value)}
          className="w-full px-3 py-2 border border-stone-300 dark:border-stone-700 rounded-lg bg-transparent text-sm focus:outline-none focus:ring-2 focus:ring-stone-400"
        />

        {tab === 'text' ? (
          <>
            <textarea
              placeholder="Cole o texto japonês aqui..."
              value={text}
              onChange={e => setText(e.target.value)}
              rows={8}
              className="w-full px-3 py-2 border border-stone-300 dark:border-stone-700 rounded-lg bg-transparent text-sm font-jp resize-none focus:outline-none focus:ring-2 focus:ring-stone-400"
            />
            {error && <p className="text-red-500 text-sm">{error}</p>}
            <Button onClick={handleImportText} disabled={!text.trim() || loading}>
              {loading ? <><Loader2 className="w-4 h-4 animate-spin" /> Processando...</> : <><Upload className="w-4 h-4" /> Importar</>}
            </Button>
          </>
        ) : (
          <>
            <div
              onClick={() => fileRef.current?.click()}
              className="border-2 border-dashed border-stone-300 dark:border-stone-700 rounded-xl p-8 text-center cursor-pointer hover:border-stone-400 dark:hover:border-stone-500 transition-colors"
            >
              {loading ? (
                <Spinner />
              ) : (
                <>
                  <Image className="w-10 h-10 mx-auto mb-2 text-stone-400" />
                  <p className="text-sm text-stone-500">Clique para selecionar foto de página</p>
                  <p className="text-xs text-stone-400 mt-1">JPG, PNG, WebP</p>
                </>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={e => {
                const file = e.target.files?.[0];
                if (file) handleImportPhoto(file);
              }}
            />
            {error && <p className="text-red-500 text-sm">{error}</p>}
          </>
        )}
      </div>
    </Modal>
  );
}
