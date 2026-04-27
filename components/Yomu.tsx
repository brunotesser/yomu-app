'use client';
import { useState, useEffect, useRef, useCallback } from 'react';
import { Play, Pause, SkipBack, SkipForward, Mic2, Volume2, RefreshCw } from 'lucide-react';
import { storage, type Book, type Token } from '@/lib/storage';
import { type VocabEntry, createEntry, review, isDue } from '@/lib/srs';
import { speakAuto, speakWord, stopAll, updateAudioSpeed } from '@/lib/audio';
import { Modal } from './ui';
import ImportSheet from './ImportSheet';
import ShadowingView from './ShadowingView';
import sampleBook from '@/data/sample-book';
import habitosBook from '@/data/habitos-atomicos';

type View = 'library' | 'reading' | 'srs' | 'stats';

type TatoebaToken   = { surface: string; reading: string; pos: string };
type TatoebaExample = { japanese: string; translation: string; tokens: TatoebaToken[] };
type DictSense  = { definitions: string[]; pos: string[]; tags: string[]; info: string[] };
type DictEntry  = {
  slug: string; is_common: boolean; jlpt: string | null; tags: string[];
  japanese: { word?: string; reading?: string }[];
  senses: DictSense[];
};
type KanjiEntry = {
  kanji: string; meanings: string[];
  kun_readings: string[]; on_readings: string[];
  stroke_count: number; grade: number | null; jlpt: number | null;
};
type DictResult = { entries: DictEntry[]; kanji: KanjiEntry[] };

/* ── colour helpers ── */
const FAM_BG    = ['rgba(168,85,63,.20)','rgba(184,137,94,.24)','rgba(122,136,102,.22)','transparent'] as const;
const FAM_LABEL = ['Nova','Aprendendo','Conhecida','Dominada'] as const;
const FAM_DOT   = ['var(--brick)','var(--ochre)','var(--moss)','var(--ink-ghost)'] as const;
function jlptStyle(j: string) {
  const map: Record<string,{bg:string,color:string}> = {
    N5:{bg:'#d1fae5',color:'#065f46'}, N4:{bg:'#ccfbf1',color:'#0f766e'},
    N3:{bg:'#dbeafe',color:'#1d4ed8'}, N2:{bg:'#ede9fe',color:'#6d28d9'},
    N1:{bg:'#fee2e2',color:'#b91c1c'},
  };
  return map[j] ?? {bg:'var(--paper-deep)',color:'var(--ink-soft)'};
}

const BOOK_TONES = ['#cfd4be','#c08e7a','#94a4af','#c4ab7c','#a88693','#b8ae93'] as const;

/* ─────────────────────────────── */
export default function Yomu() {
  const [view,           setView]           = useState<View>('library');
  const [books,          setBooks]          = useState<Book[]>([]);
  const [vocab,          setVocab]          = useState<Record<string, VocabEntry>>({});
  const [settings,       setSettings]       = useState({ darkMode: false, audioSpeed: 1.0 });
  const [stats,          setStats]          = useState({ streak: 0, lastStudyDate: '', totalReviews: 0, sessionsCount: 0 });
  const [activeBook,     setActiveBook]     = useState<Book | null>(null);
  const [sentenceIdx,    setSentenceIdx]    = useState(0);
  const [showImport,     setShowImport]     = useState(false);
  const [showShadowing,  setShowShadowing]  = useState(false);
  const [isPlaying,      setIsPlaying]      = useState(false);
  const [audioProgress,  setAudioProgress]  = useState(0);
  const [activeTokenIdx, setActiveTokenIdx] = useState(-1);
  const [syncOffset] = useState(0.10);
  const [selectedToken,  setSelectedToken]  = useState<Token | null>(null);
  const [showTokenModal, setShowTokenModal] = useState(false);
  const [srsQueue,       setSrsQueue]       = useState<VocabEntry[]>([]);
  const [srsIdx,         setSrsIdx]         = useState(0);
  const [srsFlipped,     setSrsFlipped]     = useState(false);
  const [tatoeba,        setTatoeba]        = useState<TatoebaExample[]>([]);
  const [dictData,       setDictData]       = useState<DictResult | null>(null);
  const [dictLoading,    setDictLoading]    = useState(false);
  const [playMode,       setPlayMode]       = useState<'single' | 'continuous'>('single');
  const [loading,        setLoading]        = useState(true);

  const stopRef      = useRef<(() => void) | null>(null);
  const debounceRef  = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoPlayRef  = useRef(false);
  const syncOffsetRef = useRef(0.10);
  useEffect(() => { syncOffsetRef.current = syncOffset; }, [syncOffset]);

  const sentence = activeBook?.sentences[sentenceIdx] ?? null;

  /* ── boot ── */
  useEffect(() => {
    (async () => {
      let allBooks = await storage.books.getAll();
      if (allBooks.length === 0) {
        await storage.books.save(sampleBook);
        await storage.books.save(habitosBook);
        allBooks = [sampleBook, habitosBook];
      } else {
        if (!allBooks.find(b => b.id === 'habitos-atomicos')) {
          await storage.books.save(habitosBook);
          allBooks = [habitosBook, ...allBooks];
        }
      }
      const allVocab = await storage.vocab.getAll();
      const vocabMap: Record<string, VocabEntry> = {};
      allVocab.forEach(v => { vocabMap[v.surface] = v; });
      const s  = await storage.settings.get();
      const st = await storage.stats.get();
      setBooks(allBooks); setVocab(vocabMap);
      setSettings(s); setStats(st); setLoading(false);
      if (s.darkMode) document.documentElement.classList.add('dark');
      updateStreak(st);
    })();
  }, []);

  function updateStreak(st: typeof stats) {
    const today     = new Date().toDateString();
    if (st.lastStudyDate === today) return;
    const yesterday = new Date(Date.now() - 86400000).toDateString();
    const newStreak = st.lastStudyDate === yesterday ? st.streak + 1 : 1;
    const updated   = { ...st, streak: newStreak, lastStudyDate: today, sessionsCount: st.sessionsCount + 1 };
    setStats(updated);
    storage.stats.save(updated);
  }

  function toggleDark() {
    const next = !settings.darkMode;
    document.documentElement.classList.toggle('dark', next);
    const updated = { ...settings, darkMode: next };
    setSettings(updated);
    storage.settings.save(updated);
  }

  function setSpeed(speed: number) {
    const updated = { ...settings, audioSpeed: speed };
    setSettings(updated);
    storage.settings.save(updated);
    updateAudioSpeed(speed);
  }

  const saveVocab = useCallback((entry: VocabEntry) => {
    setVocab(prev => ({ ...prev, [entry.surface]: entry }));
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => storage.vocab.save(entry), 400);
  }, []);

  function openBook(book: Book) {
    setActiveBook(book); setSentenceIdx(0);
    setView('reading'); stopAll();
  }

  async function playSentenceAt(book: Book, idx: number, isAuto: boolean) {
    const sent = book.sentences[idx];
    if (!sent) return;
    stopAll();
    setSentenceIdx(idx); setIsPlaying(true);
    setAudioProgress(0); setActiveTokenIdx(-1);

    let tokenTimings: { surface: string; start: number; end: number }[] = [];
    if (sent.audioFile) {
      try {
        const res = await fetch(sent.audioFile.replace('.mp3', '.timing.json'), { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          tokenTimings = Array.isArray(data) ? data : (data.tokens ?? []);
        }
      } catch {}
    }

    const stop = await speakAuto(
      sent.japanese, sent.audioFile, settings.audioSpeed,
      (currentTime, duration) => {
        const el = document.getElementById('audio-progress');
        if (el) el.style.width = `${(currentTime / duration) * 100}%`;
        else setAudioProgress(currentTime / duration);
        if (tokenTimings.length > 0) {
          const t = currentTime + syncOffsetRef.current;
          let tidx = -1;
          for (let i = tokenTimings.length - 1; i >= 0; i--) {
            if (t >= tokenTimings[i].start) { tidx = i; break; }
          }
          setActiveTokenIdx(prev => prev !== tidx ? tidx : prev);
        }
      },
      () => {
        if (isAuto && autoPlayRef.current && idx + 1 < book.sentences.length) {
          setTimeout(() => { if (autoPlayRef.current) playSentenceAt(book, idx + 1, true); }, 600);
        } else {
          autoPlayRef.current = false;
          setIsPlaying(false); setActiveTokenIdx(-1);
        }
      }
    );
    stopRef.current = stop;
  }

  function playSentence()    { if (!activeBook) return; autoPlayRef.current = false; playSentenceAt(activeBook, sentenceIdx, false); }
  function startContinuous() { if (!activeBook) return; autoPlayRef.current = true;  playSentenceAt(activeBook, sentenceIdx, true);  }
  function stopSentence()    { autoPlayRef.current = false; stopRef.current?.(); stopAll(); setIsPlaying(false); setActiveTokenIdx(-1); }
  function nextSentence()    { stopSentence(); if (!activeBook) return; if (sentenceIdx < activeBook.sentences.length - 1) setSentenceIdx(i => i + 1); }
  function prevSentence()    { stopSentence(); setSentenceIdx(i => Math.max(0, i - 1)); }

  function openTokenModal(token: Token) {
    if (!token.surface.trim() || token.pos === '記号') return;
    setSelectedToken(token); setShowTokenModal(true);
    setDictData(null);
    const lookup = token.base ?? token.surface;
    fetchTatoeba(lookup); fetchDictionary(lookup);
  }

  async function fetchDictionary(word: string) {
    setDictLoading(true);
    try { const res = await fetch(`/api/dictionary?word=${encodeURIComponent(word)}`); if (res.ok) setDictData(await res.json()); }
    catch {}
    setDictLoading(false);
  }

  async function fetchTatoeba(word: string) {
    setTatoeba([]);
    try { const res = await fetch(`/api/tatoeba?word=${encodeURIComponent(word)}`); if (res.ok) { const d = await res.json(); setTatoeba(d.examples ?? []); } }
    catch {}
  }

  function setFamiliarity(surface: string, level: 0|1|2|3) {
    const existing = vocab[surface];
    if (existing) saveVocab({ ...existing, familiarity: level });
    else if (selectedToken) saveVocab(createEntry(surface, selectedToken.reading ?? '', undefined));
  }

  function openSRS() {
    const due = Object.values(vocab).filter(isDue);
    setSrsQueue(due.sort(() => Math.random() - 0.5));
    setSrsIdx(0); setSrsFlipped(false); setView('srs');
  }

  function reviewSRS(quality: 0|1|2|3) {
    const card = srsQueue[srsIdx]; if (!card) return;
    const updated = review(card, quality);
    saveVocab(updated);
    const updatedStats = { ...stats, totalReviews: stats.totalReviews + 1 };
    setStats(updatedStats); storage.stats.save(updatedStats);
    if (srsIdx + 1 >= srsQueue.length) setView('stats');
    else { setSrsIdx(i => i + 1); setSrsFlipped(false); }
  }

  async function importBook(book: Book) {
    await storage.books.save(book);
    setBooks(prev => [book, ...prev.filter(b => b.id !== book.id)]);
  }

  async function deleteBook(id: string) {
    await storage.books.delete(id);
    setBooks(prev => prev.filter(b => b.id !== id));
    if (activeBook?.id === id) { setActiveBook(null); setView('library'); }
  }

  const dueCount   = Object.values(vocab).filter(isDue).length;
  const knownCount = Object.values(vocab).filter(v => v.familiarity >= 2).length;
  const coverage   = activeBook ? (() => {
    const tokens = activeBook.sentences.flatMap(s => s.tokens.filter(t => t.pos !== '記号'));
    const known  = tokens.filter(t => (vocab[t.surface]?.familiarity ?? 0) >= 2);
    return tokens.length ? Math.round((known.length / tokens.length) * 100) : 0;
  })() : 0;

  /* ═══════════════════════════════ LOADING ═══════════════════════════════ */
  if (loading) return (
    <div style={{ display:'flex', alignItems:'center', justifyContent:'center', minHeight:'100vh', background:'var(--paper-bg)' }}>
      <div style={{ fontFamily:'var(--serif-jp)', fontSize:48, color:'var(--ink-ghost)' }}>読</div>
    </div>
  );

  /* ════════════ NAV helper ════════════ */
  const navItems = [
    { id: 'library' as View, kanji: '本', label: 'Biblioteca' },
    { id: 'reading' as View, kanji: '読', label: 'Leitura' },
    { id: 'srs'     as View, kanji: '復', label: 'Revisão',  badge: dueCount },
    { id: 'stats'   as View, kanji: '統', label: 'Estatísticas' },
  ] as const;

  /* ═══════════════════════════════════════════════════════════════════════
     RENDER
  ═══════════════════════════════════════════════════════════════════════ */
  return (
    <div className={settings.darkMode ? 'dark' : ''}
      style={{ display:'grid', gridTemplateColumns:'244px 1fr', minHeight:'100vh', background:'var(--paper-bg)', color:'var(--ink)' }}>

      {/* ══════════════════════════════════════════
          SIDEBAR
      ══════════════════════════════════════════ */}
      <aside style={{
        borderRight:'1px solid var(--line)', padding:'28px 22px',
        display:'flex', flexDirection:'column', gap:24,
        position:'sticky', top:0, height:'100vh', overflowY:'auto',
      }}>
        {/* Brand */}
        <div style={{ display:'flex', alignItems:'baseline', gap:10 }}>
          <span style={{ fontFamily:'var(--serif-jp)', fontSize:28, fontWeight:600, lineHeight:1, color:'var(--ink)' }}>読む</span>
          <span style={{ fontSize:12, letterSpacing:'0.22em', textTransform:'uppercase', color:'var(--ink-faint)' }}>Yomu</span>
        </div>

        {/* Nav */}
        <nav style={{ display:'flex', flexDirection:'column', gap:2 }}>
          <div style={{ fontFamily:'monospace', fontSize:10, letterSpacing:'0.18em', textTransform:'uppercase', color:'var(--ink-faint)', padding:'0 10px', marginBottom:6 }}>
            Navegação
          </div>
          {navItems.map(item => {
            const active = view === item.id;
            return (
              <button key={item.id}
                onClick={() => {
                  if (item.id === 'srs') { openSRS(); return; }
                  stopAll(); autoPlayRef.current = false; setView(item.id);
                }}
                style={{
                  display:'flex', alignItems:'center', gap:12,
                  padding:'9px 10px', border:'none', borderRadius:6,
                  background: active ? 'var(--paper-panel)' : 'transparent',
                  color: active ? 'var(--ink)' : 'var(--ink-soft)',
                  textAlign:'left', fontSize:14, cursor:'pointer',
                  position:'relative', transition:'all 0.15s',
                }}>
                {active && (
                  <span style={{
                    position:'absolute', left:-22, top:'50%', transform:'translateY(-50%)',
                    width:3, height:18, background:'var(--brick)', borderRadius:'0 2px 2px 0',
                  }} />
                )}
                <span style={{ fontFamily:'var(--serif-jp)', fontSize:16, width:18, textAlign:'center', color: active ? 'var(--brick)' : 'var(--ink-faint)', flexShrink:0 }}>
                  {item.kanji}
                </span>
                <span style={{ fontFamily:'serif' }}>{item.label}</span>
                {'badge' in item && item.badge > 0 && (
                  <span style={{
                    marginLeft:'auto', fontFamily:'monospace', fontSize:11,
                    background: active ? 'var(--brick)' : 'var(--paper-deep)',
                    color: active ? 'var(--paper-panel)' : 'var(--ink-soft)',
                    padding:'1px 6px', borderRadius:3,
                  }}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Streak card */}
        <div style={{ marginTop:'auto', padding:14, background:'var(--paper-panel)', border:'1px solid var(--line)', borderRadius:8 }}>
          <div style={{ display:'flex', alignItems:'baseline', gap:8 }}>
            <span style={{ fontSize:30, fontWeight:600, lineHeight:1 }}>{stats.streak}</span>
            <span style={{ fontFamily:'var(--serif-jp)', fontSize:13, color:'var(--ink-soft)' }}>日連続 · dias</span>
          </div>
          <div style={{ marginTop:8, fontFamily:'monospace', fontSize:10, color:'var(--ink-faint)', letterSpacing:'0.1em' }}>streak de estudo</div>
        </div>

        {/* Bottom controls */}
        <div style={{ display:'flex', gap:6 }}>
          <button onClick={() => setShowImport(true)}
            style={{ flex:1, padding:'6px 10px', background:'transparent', border:'1px solid var(--line)', borderRadius:6, color:'var(--ink-soft)', fontSize:12, cursor:'pointer' }}>
            + Importar
          </button>
          <button onClick={toggleDark}
            style={{ padding:'6px 10px', background:'transparent', border:'1px solid var(--line)', borderRadius:6, color:'var(--ink-soft)', fontSize:16, cursor:'pointer' }}>
            {settings.darkMode ? '☀' : '🌙'}
          </button>
        </div>
      </aside>

      {/* ══════════════════════════════════════════
          MAIN
      ══════════════════════════════════════════ */}
      <main style={{ minWidth:0 }}>

        {/* ── LIBRARY ── */}
        {view === 'library' && (
          <div>
            <div style={{ padding:'28px 40px 18px', display:'flex', alignItems:'flex-end', justifyContent:'space-between', borderBottom:'1px solid var(--line)' }}>
              <div>
                <h1 style={{ fontFamily:'var(--serif-jp)', fontSize:28, fontWeight:500, margin:0, color:'var(--ink)' }}>
                  本棚{' '}
                  <span style={{ fontSize:18, fontFamily:'serif', fontStyle:'italic', fontWeight:400, color:'var(--ink-faint)', marginLeft:8 }}>
                    · biblioteca
                  </span>
                </h1>
                <span style={{ display:'block', fontFamily:'serif', fontStyle:'italic', fontSize:13, color:'var(--ink-faint)', marginTop:4 }}>
                  {books.length} livro{books.length !== 1 ? 's' : ''} · {knownCount} palavras conhecidas
                </span>
              </div>
              <button onClick={() => setShowImport(true)}
                style={{ padding:'8px 14px', border:'1px solid var(--line)', borderRadius:5, background:'var(--ink)', color:'var(--paper-bg)', fontSize:13, cursor:'pointer' }}>
                + Importar
              </button>
            </div>

            <div style={{ padding:'32px 40px' }}>
              {books.length === 0 ? (
                <div style={{ textAlign:'center', padding:'60px 0', color:'var(--ink-faint)' }}>
                  <div style={{ fontSize:48, marginBottom:12 }}>📚</div>
                  <p style={{ fontFamily:'serif', fontSize:16 }}>Nenhum livro ainda.</p>
                  <button onClick={() => setShowImport(true)}
                    style={{ marginTop:20, padding:'10px 24px', background:'var(--ink)', color:'var(--paper-bg)', border:'none', borderRadius:6, cursor:'pointer', fontSize:14 }}>
                    Importar texto
                  </button>
                </div>
              ) : (
                <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(200px,1fr))', gap:24 }}>
                  {books.map((book, bi) => {
                    const bg = BOOK_TONES[bi % BOOK_TONES.length];
                    const prog = (() => {
                      const tokens = book.sentences.flatMap(s => s.tokens.filter(t => t.pos !== '記号'));
                      const known  = tokens.filter(t => (vocab[t.surface]?.familiarity ?? 0) >= 2);
                      return tokens.length ? Math.round((known.length / tokens.length) * 100) : 0;
                    })();
                    return (
                      <div key={book.id} className="book-card-wrap" style={{ cursor:'pointer' }} onClick={() => openBook(book)}>
                        {/* Cover */}
                        <div style={{
                          aspectRatio:'3/4', borderRadius:'2px 6px 6px 2px', position:'relative',
                          background:`linear-gradient(135deg, ${bg}cc, ${bg})`,
                          border:'1px solid var(--line)',
                          boxShadow:'inset 4px 0 0 rgba(58,53,44,.06), inset 5px 0 0 rgba(255,255,255,.25), 0 8px 24px -12px rgba(70,62,48,.22)',
                          overflow:'hidden', display:'flex', alignItems:'stretch', padding:'14px 18px 14px 28px',
                        }}>
                          <div style={{ writingMode:'vertical-rl', textOrientation:'upright', fontFamily:'var(--serif-jp)', fontSize:20, fontWeight:500, color:'var(--ink)', letterSpacing:'0.1em', marginLeft:'auto', lineHeight:1.4 }}>
                            {book.title}
                          </div>
                          <button
                            className="book-delete-btn"
                            onClick={e => { e.stopPropagation(); deleteBook(book.id); }}
                            style={{ position:'absolute', top:8, right:8, background:'rgba(252,246,230,.75)', border:'none', borderRadius:4, padding:'2px 7px', fontSize:11, color:'var(--brick)', cursor:'pointer', opacity:0, transition:'opacity 0.15s' }}>
                            🗑
                          </button>
                        </div>
                        {/* Meta */}
                        <div style={{ marginTop:10 }}>
                          <div style={{ fontFamily:'var(--serif-jp)', fontSize:14, fontWeight:500, color:'var(--ink)' }}>{book.title}</div>
                          <div style={{ fontSize:12, color:'var(--ink-faint)', marginTop:2 }}>{book.sentences.length} frases</div>
                          <div style={{ marginTop:6, display:'flex', alignItems:'center', gap:8 }}>
                            <div style={{ flex:1, height:2, background:'var(--paper-deep)', borderRadius:1, overflow:'hidden' }}>
                              <div style={{ height:'100%', background:'var(--moss)', width:`${prog}%` }} />
                            </div>
                            <span style={{ fontFamily:'monospace', fontSize:10, color:'var(--ink-faint)' }}>{prog}%</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── READING ── */}
        {view === 'reading' && activeBook && sentence && (() => {
          let ci = 0;
          const playing  = isPlaying && activeTokenIdx >= 0;
          const tranMs   = Math.round(50 / settings.audioSpeed);
          const tran     = `opacity ${tranMs}ms, color ${tranMs}ms, box-shadow ${tranMs}ms`;

          return (
            <div style={{ display:'grid', gridTemplateColumns:'1fr 260px', minHeight:'100vh' }}>
              {/* ── Canvas ── */}
              <div style={{ padding:'32px 40px 60px', borderRight:'1px solid var(--line)' }}>
                {/* Header */}
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:18, fontFamily:'var(--serif-jp)', fontSize:14, color:'var(--ink-soft)' }}>
                  <span>{activeBook.title}</span>
                  <span style={{ fontFamily:'monospace', fontSize:12, color:'var(--ink-faint)', letterSpacing:'0.06em' }}>
                    {sentenceIdx + 1} / {activeBook.sentences.length}
                  </span>
                </div>

                {/* Progress */}
                <div style={{ height:2, background:'var(--paper-deep)', borderRadius:1, marginBottom:32, overflow:'hidden' }}>
                  <div style={{ height:'100%', background:'var(--moss)', width:`${((sentenceIdx+1)/activeBook.sentences.length)*100}%`, transition:'width 0.3s' }} />
                </div>

                {/* ── Tategaki panel ── */}
                <div className="tategaki-panel font-jp" style={{
                  fontSize:22, lineHeight:2.2, letterSpacing:'0.04em',
                  padding:'28px 40px',
                  background:'var(--paper-panel)',
                  border:'1px solid var(--line)',
                  borderRadius:8,
                  boxShadow:'0 1px 0 rgba(70,62,48,.03), 0 8px 24px -12px rgba(70,62,48,.14)',
                }}>
                  {sentence.tokens.map((token, i) => {
                    if (token.pos === '記号' || !token.surface.trim()) return (
                      <span key={i} style={{ transition:tran, color:'var(--ink-ghost)', opacity: playing ? 0.3 : 1 }}>
                        {token.surface}
                      </span>
                    );
                    const mi    = ci++;
                    const entry = vocab[token.surface];
                    const fam   = (entry?.familiarity ?? 0) as 0|1|2|3;
                    const active= mi === activeTokenIdx && activeTokenIdx >= 0;
                    return (
                      <ruby key={i} onClick={() => openTokenModal(token)} style={{
                        transition:tran,
                        background: active ? 'rgba(74,93,107,.32)' : FAM_BG[fam],
                        borderRadius:3,
                        opacity: playing && !active ? 0.18 : 1,
                        boxShadow: active ? '0 0 0 1px rgba(74,93,107,.55), 0 0 14px rgba(74,93,107,.25)' : 'none',
                        color: active ? 'var(--indigo)' : 'var(--ink)',
                      }}>
                        {token.surface}
                        {token.reading && (!entry || fam < 2) && (
                          <rt style={{ color: active ? 'var(--indigo)' : 'var(--ink-faint)', opacity: active ? 1 : 0.65 }}>
                            {token.reading}
                          </rt>
                        )}
                      </ruby>
                    );
                  })}
                </div>

              </div>

              {/* ── Meta sidebar ── */}
              <div style={{ padding:'28px 22px', display:'flex', flexDirection:'column', gap:18 }}>

                {/* Audio card */}
                <div style={{ background:'var(--paper-panel)', border:'1px solid var(--line)', borderRadius:8, padding:16 }}>
                  <div style={{ fontFamily:'var(--serif-jp)', fontSize:12, color:'var(--ink-soft)', marginBottom:6 }}>Áudio · audiobook</div>
                  <div style={{ fontFamily:'serif', fontSize:13, color:'var(--ink)', marginBottom:12, lineHeight:1.4 }}>{activeBook.title}</div>

                  {/* Audio progress bar */}
                  <div style={{ height:3, background:'var(--paper-deep)', borderRadius:2, marginBottom:14, overflow:'hidden' }}>
                    <div id="audio-progress" style={{ height:'100%', background:'var(--brick)', width:`${audioProgress*100}%`, transition:'none', borderRadius:2 }} />
                  </div>

                  {/* Play controls */}
                  <div style={{ display:'flex', alignItems:'center', justifyContent:'center', gap:10, marginBottom:12 }}>
                    <button onClick={prevSentence} disabled={sentenceIdx === 0}
                      style={{ width:32, height:32, borderRadius:'50%', border:'1px solid var(--line)', background:'var(--paper-bg)', color:'var(--ink-soft)', display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer', opacity:sentenceIdx===0?0.3:1 }}>
                      <SkipBack className="w-4 h-4" />
                    </button>
                    <button
                      onClick={isPlaying ? stopSentence : (playMode==='continuous' ? startContinuous : playSentence)}
                      style={{ width:44, height:44, borderRadius:'50%', border:'none', background: playMode==='continuous' && !isPlaying ? 'var(--ochre)' : 'var(--ink)', color:'var(--paper-bg)', display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer' }}>
                      {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5" />}
                    </button>
                    <button onClick={nextSentence} disabled={sentenceIdx===activeBook.sentences.length-1}
                      style={{ width:32, height:32, borderRadius:'50%', border:'1px solid var(--line)', background:'var(--paper-bg)', color:'var(--ink-soft)', display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer', opacity:sentenceIdx===activeBook.sentences.length-1?0.3:1 }}>
                      <SkipForward className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Speed */}
                  <div style={{ display:'flex', gap:4, justifyContent:'center', marginBottom:14, flexWrap:'wrap' }}>
                    {[0.6, 0.75, 0.9, 1.0, 1.15].map(s => (
                      <button key={s} onClick={() => setSpeed(s)}
                        style={{ fontFamily:'monospace', fontSize:10, padding:'3px 6px', borderRadius:3, border: settings.audioSpeed===s ? '1px solid var(--line)' : '1px solid transparent', background: settings.audioSpeed===s ? 'var(--paper-bg)' : 'transparent', color: settings.audioSpeed===s ? 'var(--ink)' : 'var(--ink-faint)', cursor:'pointer' }}>
                        {s}×
                      </button>
                    ))}
                  </div>

                  {/* Mode + shadowing */}
                  <div style={{ display:'flex', gap:6, paddingTop:12, borderTop:'1px solid var(--line)' }}>
                    <button
                      onClick={() => { setPlayMode(playMode==='single'?'continuous':'single'); autoPlayRef.current=false; }}
                      style={{ flex:1, padding:'5px 8px', fontSize:11, borderRadius:5, border:'1px solid var(--line)', background: playMode==='continuous'?'var(--ochre)':'var(--paper-panel)', color: playMode==='continuous'?'white':'var(--ink-soft)', cursor:'pointer' }}>
                      ↻ {playMode==='continuous' ? 'Contínuo' : 'Frase'}
                    </button>
                    <button onClick={() => setShowShadowing(true)}
                      style={{ padding:'5px 10px', fontSize:11, borderRadius:5, border:'1px solid var(--line)', background:'var(--paper-panel)', color:'var(--ink-soft)', cursor:'pointer', display:'flex', alignItems:'center', gap:4 }}>
                      <Mic2 className="w-3 h-3" /> Shadow
                    </button>
                  </div>
                </div>

                {/* Familiarity legend */}
                <div style={{ background:'var(--paper-panel)', border:'1px solid var(--line)', borderRadius:8, padding:'14px 16px' }}>
                  <div style={{ fontFamily:'monospace', fontSize:10, letterSpacing:'0.16em', textTransform:'uppercase', color:'var(--ink-faint)', marginBottom:10 }}>Familiaridade</div>
                  {FAM_LABEL.map((label, fi) => {
                    const count = sentence.tokens.filter(t => t.pos!=='記号' && (vocab[t.surface]?.familiarity??0)===fi).length;
                    return (
                      <div key={fi} style={{ display:'flex', alignItems:'center', gap:10, padding:'4px 0', fontFamily:'serif', fontSize:12, color:'var(--ink-soft)' }}>
                        <div style={{ width:14, height:14, borderRadius:3, background: fi<3 ? FAM_BG[fi] : 'transparent', border: fi===3?'1px dashed var(--line)':undefined }} />
                        <span>{label}</span>
                        <span style={{ marginLeft:'auto', fontFamily:'monospace', fontSize:10, color:'var(--ink-faint)' }}>{count}</span>
                      </div>
                    );
                  })}
                </div>

                {/* Stats quick */}
                <div style={{ background:'var(--paper-panel)', border:'1px solid var(--line)', borderRadius:8, padding:'14px 16px' }}>
                  <div style={{ fontFamily:'monospace', fontSize:10, letterSpacing:'0.16em', textTransform:'uppercase', color:'var(--ink-faint)', marginBottom:10 }}>Livro</div>
                  <div style={{ fontFamily:'serif', fontSize:12, color:'var(--ink-soft)', display:'flex', flexDirection:'column', gap:4 }}>
                    <div style={{ display:'flex', justifyContent:'space-between' }}><span>Frases</span><span style={{ fontFamily:'monospace', color:'var(--ink)' }}>{activeBook.sentences.length}</span></div>
                    <div style={{ display:'flex', justifyContent:'space-between' }}><span>Cobertura</span><span style={{ fontFamily:'monospace', color:'var(--ink)' }}>{coverage}%</span></div>
                    <div style={{ display:'flex', justifyContent:'space-between' }}><span>Streak</span><span style={{ fontFamily:'monospace', color:'var(--ink)' }}>{stats.streak} dias</span></div>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* ── SRS ── */}
        {view === 'srs' && (
          <div>
            <div style={{ padding:'28px 40px 18px', borderBottom:'1px solid var(--line)' }}>
              <h1 style={{ fontFamily:'var(--serif-jp)', fontSize:28, fontWeight:500, margin:0, color:'var(--ink)' }}>
                復習{' '}
                <span style={{ fontSize:18, fontFamily:'serif', fontStyle:'italic', fontWeight:400, color:'var(--ink-faint)', marginLeft:8 }}>· revisão SM-2</span>
              </h1>
            </div>
            <div style={{ padding:'40px', maxWidth:720, margin:'0 auto' }}>
              {srsQueue.length === 0 ? (
                <div style={{ textAlign:'center', padding:'60px 0', color:'var(--ink-faint)' }}>
                  <div style={{ fontSize:48, marginBottom:12 }}>✓</div>
                  <p style={{ fontFamily:'serif', fontSize:18 }}>Nenhuma revisão pendente!</p>
                  <button onClick={() => setView('library')} style={{ marginTop:20, padding:'10px 24px', background:'var(--ink)', color:'var(--paper-bg)', border:'none', borderRadius:6, cursor:'pointer' }}>
                    Voltar à biblioteca
                  </button>
                </div>
              ) : srsIdx >= srsQueue.length ? (
                <div style={{ textAlign:'center', padding:'60px 0' }}>
                  <div style={{ fontSize:48, marginBottom:12 }}>✓</div>
                  <p style={{ fontFamily:'serif', fontSize:18, color:'var(--ink)' }}>Revisão concluída!</p>
                  <p style={{ color:'var(--ink-faint)', marginTop:4 }}>{srsQueue.length} palavras revisadas</p>
                  <button onClick={() => setView('library')} style={{ marginTop:20, padding:'10px 24px', background:'var(--ink)', color:'var(--paper-bg)', border:'none', borderRadius:6, cursor:'pointer' }}>
                    Voltar
                  </button>
                </div>
              ) : (
                <>
                  <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:24, fontFamily:'monospace', fontSize:11, color:'var(--ink-faint)' }}>
                    <span>{srsIdx + 1} / {srsQueue.length}</span>
                    <div style={{ width:120, height:2, background:'var(--paper-deep)', borderRadius:1, overflow:'hidden' }}>
                      <div style={{ height:'100%', background:'var(--moss)', width:`${(srsIdx/srsQueue.length)*100}%` }} />
                    </div>
                    <span>{srsQueue.length - srsIdx - 1} restantes</span>
                  </div>

                  <div onClick={() => setSrsFlipped(true)} style={{
                    background:'var(--paper-panel)', border:'1px solid var(--line)', borderRadius:12,
                    padding:'56px 48px 32px', minHeight:380, display:'flex', flexDirection:'column',
                    alignItems:'center', textAlign:'center', cursor:'pointer', position:'relative',
                    boxShadow:'0 1px 0 rgba(70,62,48,.03), 0 8px 24px -12px rgba(70,62,48,.14)',
                  }}>
                    <div style={{ fontFamily:'var(--serif-jp)', fontSize:78, fontWeight:500, lineHeight:1.1, marginBottom:12 }}>
                      {srsQueue[srsIdx].surface}
                    </div>
                    {srsQueue[srsIdx].reading && (
                      <div style={{ fontFamily:'var(--serif-jp)', fontSize:18, color:'var(--ink-soft)', letterSpacing:'0.1em', marginBottom:32 }}>
                        {srsQueue[srsIdx].reading}
                      </div>
                    )}
                    {srsFlipped ? (
                      srsQueue[srsIdx].meaning && (
                        <div style={{ fontFamily:'serif', fontSize:22, color:'var(--ink)', margin:'20px 0 14px' }}>
                          {srsQueue[srsIdx].meaning}
                        </div>
                      )
                    ) : (
                      <div style={{ marginTop:'auto', fontFamily:'serif', fontStyle:'italic', fontSize:13, color:'var(--ink-faint)' }}>
                        Toque para revelar →
                      </div>
                    )}
                  </div>

                  {srsFlipped && (
                    <div style={{ marginTop:22, display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:10 }}>
                      {([
                        { q: 0 as const, label:'Errei',    color:'var(--brick)'  },
                        { q: 1 as const, label:'Difícil',  color:'var(--ochre)'  },
                        { q: 2 as const, label:'Ok',        color:'var(--moss)'   },
                        { q: 3 as const, label:'Fácil ✓',  color:'var(--indigo)' },
                      ]).map(({ q, label, color }) => (
                        <button key={q} onClick={() => reviewSRS(q)} style={{
                          padding:'16px 10px', border:`2px solid ${color}`, borderRadius:8,
                          background:'var(--paper-panel)', display:'flex', flexDirection:'column',
                          alignItems:'center', gap:6, cursor:'pointer', fontFamily:'serif', fontSize:13, color:'var(--ink)',
                        }}>
                          <div style={{ width:8, height:8, borderRadius:'50%', background:color }} />
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* ── STATS ── */}
        {view === 'stats' && (
          <div>
            <div style={{ padding:'28px 40px 18px', borderBottom:'1px solid var(--line)' }}>
              <h1 style={{ fontFamily:'var(--serif-jp)', fontSize:28, fontWeight:500, margin:0, color:'var(--ink)' }}>
                統計{' '}
                <span style={{ fontSize:18, fontFamily:'serif', fontStyle:'italic', fontWeight:400, color:'var(--ink-faint)', marginLeft:8 }}>· estatísticas</span>
              </h1>
            </div>
            <div style={{ padding:'32px 40px' }}>
              <div style={{ display:'grid', gridTemplateColumns:'repeat(2,1fr)', gap:16, marginBottom:24 }}>
                {[
                  { label:'日連続 · Streak',    value:`${stats.streak} dias`  },
                  { label:'Vocab conhecido',    value:`${knownCount} palavras` },
                  { label:'Revisões totais',    value:stats.totalReviews       },
                  { label:'Sessões de estudo',  value:stats.sessionsCount      },
                ].map(item => (
                  <div key={item.label} style={{ background:'var(--paper-panel)', border:'1px solid var(--line)', borderRadius:8, padding:'16px 18px' }}>
                    <div style={{ fontFamily:'monospace', fontSize:10, letterSpacing:'0.14em', textTransform:'uppercase', color:'var(--ink-faint)' }}>{item.label}</div>
                    <div style={{ fontFamily:'serif', fontSize:28, fontWeight:500, color:'var(--ink)', lineHeight:1.1, marginTop:6 }}>{item.value}</div>
                  </div>
                ))}
              </div>

              {activeBook && (
                <div style={{ background:'var(--paper-panel)', border:'1px solid var(--line)', borderRadius:8, padding:'16px 18px', marginBottom:16 }}>
                  <div style={{ fontFamily:'serif', fontSize:14, color:'var(--ink)', marginBottom:10 }}>
                    Cobertura · {activeBook.title}
                  </div>
                  <div style={{ height:6, background:'var(--paper-deep)', borderRadius:3, overflow:'hidden' }}>
                    <div style={{ height:'100%', background:'var(--moss)', width:`${coverage}%` }} />
                  </div>
                  <div style={{ fontFamily:'serif', fontSize:12, color:'var(--ink-faint)', marginTop:6 }}>{coverage}% das palavras conhecidas</div>
                </div>
              )}

              {dueCount > 0 && (
                <button onClick={openSRS}
                  style={{ display:'flex', alignItems:'center', gap:8, padding:'10px 20px', background:'var(--ink)', color:'var(--paper-bg)', border:'none', borderRadius:6, cursor:'pointer', fontSize:14 }}>
                  <RefreshCw className="w-4 h-4" /> Revisar {dueCount} palavras
                </button>
              )}
            </div>
          </div>
        )}
      </main>

      {/* ══════════════════════════════════════════
          TOKEN MODAL
      ══════════════════════════════════════════ */}
      <Modal open={showTokenModal} onClose={() => setShowTokenModal(false)}>
        {selectedToken && (
          <div style={{ display:'flex', flexDirection:'column', gap:20 }}>
            {/* Word header */}
            <div style={{ display:'flex', alignItems:'flex-end', gap:12, paddingBottom:16, borderBottom:'1px solid var(--line)' }}>
              <div>
                <div style={{ fontFamily:'var(--serif-jp)', fontSize:52, fontWeight:500, lineHeight:1.1, color:'var(--ink)' }}>{selectedToken.surface}</div>
                {selectedToken.reading && <div style={{ fontFamily:'var(--serif-jp)', fontSize:16, color:'var(--ink-soft)', marginTop:6, letterSpacing:'0.06em' }}>{selectedToken.reading}</div>}
                {selectedToken.base && selectedToken.base !== selectedToken.surface && <div style={{ fontSize:12, color:'var(--ink-faint)', marginTop:2 }}>base: {selectedToken.base}</div>}
              </div>
              <button onClick={async () => {
                const r = await fetch('/api/tts', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ text: selectedToken.reading ?? selectedToken.surface }) });
                if (r.ok) speakWord(URL.createObjectURL(await r.blob()));
              }} style={{ marginLeft:'auto', padding:8, border:'1px solid var(--line)', borderRadius:'50%', background:'transparent', color:'var(--ink-soft)', cursor:'pointer', display:'flex' }}>
                <Volume2 className="w-5 h-5" />
              </button>
            </div>

            {/* Dictionary */}
            {dictLoading && <div style={{ textAlign:'center', color:'var(--ink-faint)', fontSize:13, padding:'8px 0' }}>Buscando...</div>}
            {dictData && dictData.entries.length > 0 && (() => {
              const entry = dictData.entries[0];
              const jc = jlptStyle(entry.jlpt ?? '');
              return (
                <div style={{ background:'var(--paper-raised)', border:'1px solid var(--line)', borderRadius:10, padding:14, display:'flex', flexDirection:'column', gap:12 }}>
                  <div style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
                    {entry.is_common && <span style={{ fontSize:11, padding:'2px 8px', borderRadius:30, background:'#d1fae5', color:'#065f46' }}>palavra comum</span>}
                    {entry.jlpt && <span style={{ fontSize:11, padding:'2px 8px', borderRadius:30, fontWeight:700, background:jc.bg, color:jc.color }}>JLPT {entry.jlpt}</span>}
                    {entry.tags[0] && <span style={{ fontSize:11, padding:'2px 8px', borderRadius:30, background:'#fff7ed', color:'#c2410c' }}>{entry.tags[0]}</span>}
                  </div>
                  <ol style={{ margin:0, padding:0, listStyle:'none', display:'flex', flexDirection:'column', gap:8 }}>
                    {entry.senses.slice(0,4).map((s, si) => (
                      <li key={si}>
                        {s.pos.length > 0 && <p style={{ fontSize:11, color:'var(--ink-faint)', margin:'0 0 2px' }}>{s.pos.join(' · ')}</p>}
                        <p style={{ fontSize:14, color:'var(--ink)', margin:0 }}><span style={{ color:'var(--ink-ghost)', marginRight:4 }}>{si+1}.</span>{s.definitions.join('; ')}</p>
                        {s.info.length > 0 && <p style={{ fontSize:11, color:'var(--ink-faint)', fontStyle:'italic', marginTop:2 }}>{s.info.join(', ')}</p>}
                      </li>
                    ))}
                  </ol>
                  {entry.japanese.length > 1 && (
                    <div>
                      <p style={{ fontSize:11, color:'var(--ink-faint)', marginBottom:4 }}>Outras formas</p>
                      <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
                        {entry.japanese.slice(1).map((j,ji) => (
                          <span key={ji} style={{ fontSize:14, fontFamily:'var(--serif-jp)', color:'var(--ink-soft)' }}>
                            {j.word ?? j.reading}{j.reading && j.word && <span style={{ fontSize:11, marginLeft:4, color:'var(--ink-faint)' }}>【{j.reading}】</span>}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {dictData.kanji.length > 0 && (
                    <div>
                      <p style={{ fontSize:11, color:'var(--ink-faint)', marginBottom:8 }}>Kanji</p>
                      <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
                        {dictData.kanji.map(k => (
                          <div key={k.kanji} style={{ display:'flex', alignItems:'flex-start', gap:12 }}>
                            <span style={{ fontFamily:'var(--serif-jp)', fontSize:40, lineHeight:1, color:'var(--ink)' }}>{k.kanji}</span>
                            <div style={{ fontSize:12, color:'var(--ink-soft)', display:'flex', flexDirection:'column', gap:2 }}>
                              <p style={{ fontWeight:500, color:'var(--ink)', margin:0 }}>{k.meanings.join(', ')}</p>
                              {k.on_readings.length > 0 && <p style={{ margin:0 }}>音: <span style={{ fontFamily:'var(--serif-jp)' }}>{k.on_readings.join('・')}</span></p>}
                              {k.kun_readings.length > 0 && <p style={{ margin:0 }}>訓: <span style={{ fontFamily:'var(--serif-jp)' }}>{k.kun_readings.join('・')}</span></p>}
                              <p style={{ color:'var(--ink-faint)', margin:0 }}>{k.stroke_count} traços{k.grade&&` · ${k.grade}º ano`}{k.jlpt&&` · JLPT N${k.jlpt}`}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Familiarity buttons */}
            <div>
              <p style={{ fontFamily:'monospace', fontSize:10, letterSpacing:'0.16em', textTransform:'uppercase', color:'var(--ink-faint)', marginBottom:10 }}>Familiaridade</p>
              <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:8 }}>
                {FAM_LABEL.map((label, i) => {
                  const cur = vocab[selectedToken.surface]?.familiarity ?? 0;
                  return (
                    <button key={i} onClick={() => setFamiliarity(selectedToken.surface, i as 0|1|2|3)}
                      style={{
                        padding:'10px 8px', borderRadius:8,
                        border: `2px solid ${cur===i ? FAM_DOT[i] : 'var(--line)'}`,
                        background:'var(--paper-panel)', cursor:'pointer',
                        display:'flex', flexDirection:'column', alignItems:'center', gap:4,
                      }}>
                      <div style={{ width:10, height:10, borderRadius:'50%', background:FAM_DOT[i] }} />
                      <span style={{ fontFamily:'var(--serif-jp)', fontSize:11 }}>
                        {['新しい','学習中','知ってる','完璧'][i]}
                      </span>
                      <span style={{ fontSize:10, color:'var(--ink-faint)' }}>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Tatoeba */}
            {tatoeba.length > 0 && (
              <div>
                <p style={{ fontFamily:'monospace', fontSize:10, letterSpacing:'0.16em', textTransform:'uppercase', color:'var(--ink-faint)', marginBottom:10 }}>Exemplos · Tatoeba</p>
                <ul style={{ margin:0, padding:0, listStyle:'none', display:'flex', flexDirection:'column', gap:10 }}>
                  {tatoeba.slice(0,3).map((ex, i) => (
                    <li key={i} style={{ background:'var(--paper-raised)', border:'1px solid var(--line)', borderLeft:`3px solid var(--moss)`, borderRadius:'0 6px 6px 0', padding:'10px 14px', display:'flex', flexDirection:'column', gap:4 }}>
                      <p style={{ fontFamily:'var(--serif-jp)', fontSize:14, lineHeight:1.8, margin:0 }}>
                        {ex.tokens.length > 0
                          ? ex.tokens.map((t, ti) =>
                              t.pos === '記号' || !t.surface.trim()
                                ? <span key={ti} style={{ color:'var(--ink-ghost)' }}>{t.surface}</span>
                                : <ruby key={ti}>{t.surface}{t.reading !== t.surface && <rt style={{ fontSize:'0.42em', letterSpacing:0, color:'var(--ink-faint)', opacity:.7 }}>{t.reading}</rt>}</ruby>
                            )
                          : ex.japanese}
                      </p>
                      {ex.translation && <p style={{ fontSize:12, color:'var(--ink-soft)', fontStyle:'italic', margin:0 }}>{ex.translation}</p>}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Modal>

      {/* Shadowing */}
      <Modal open={showShadowing} onClose={() => setShowShadowing(false)} title="Modo Shadowing">
        {sentence && <ShadowingView sentence={sentence} speed={settings.audioSpeed} onClose={() => setShowShadowing(false)} />}
      </Modal>

      <ImportSheet open={showImport} onClose={() => setShowImport(false)} onImport={importBook} />
    </div>
  );
}
