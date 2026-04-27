let currentAudio: HTMLAudioElement | null = null;
let currentRaf: number | null = null;
let currentUtterance: SpeechSynthesisUtterance | null = null;

export function stopAll() {
  if (currentRaf) { cancelAnimationFrame(currentRaf); currentRaf = null; }
  if (currentAudio) { currentAudio.pause(); currentAudio.src = ''; currentAudio = null; }
  if (typeof window !== 'undefined') window.speechSynthesis?.cancel();
  currentUtterance = null;
}

export function updateAudioSpeed(speed: number) {
  if (currentAudio) {
    currentAudio.playbackRate = speed;
  }
  if (currentUtterance) {
    currentUtterance.rate = speed;
  }
}

export function speakWithAudio(
  audioFile: string,
  speed: number,
  onTimeUpdate?: (currentTime: number, duration: number) => void,
  onEnd?: () => void
): () => void {
  stopAll();

  const audio = new Audio(audioFile);
  audio.playbackRate = speed;
  currentAudio = audio;

  function tick() {
    if (!currentAudio || currentAudio !== audio) return;
    if (audio.paused || audio.ended) return;
    if (audio.duration > 0 && onTimeUpdate) {
      onTimeUpdate(audio.currentTime, audio.duration);
    }
    currentRaf = requestAnimationFrame(tick);
  }

  audio.addEventListener('play', () => {
    currentRaf = requestAnimationFrame(tick);
  });

  audio.addEventListener('ended', () => {
    if (currentRaf) { cancelAnimationFrame(currentRaf); currentRaf = null; }
    onEnd?.();
  });

  audio.addEventListener('error', () => {
    if (currentRaf) { cancelAnimationFrame(currentRaf); currentRaf = null; }
    onEnd?.();
  });

  audio.play().catch(() => onEnd?.());

  return () => {
    if (currentRaf) { cancelAnimationFrame(currentRaf); currentRaf = null; }
    audio.pause();
    audio.src = '';
    if (currentAudio === audio) currentAudio = null;
  };
}

export function speakTTS(
  text: string,
  speed: number,
  onEnd?: () => void
): () => void {
  stopAll();
  if (typeof window === 'undefined' || !window.speechSynthesis) return () => {};
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = 'ja-JP';
  utter.rate = speed;
  currentUtterance = utter;
  if (onEnd) utter.onend = onEnd;
  const voices = window.speechSynthesis.getVoices();
  const jpVoice = voices.find(v => v.lang.startsWith('ja'));
  if (jpVoice) utter.voice = jpVoice;
  window.speechSynthesis.speak(utter);
  return stopAll;
}

export async function speakAuto(
  text: string,
  audioFile: string | undefined,
  speed: number,
  onTimeUpdate?: (currentTime: number, duration: number) => void,
  onEnd?: () => void
): Promise<() => void> {
  if (audioFile) {
    try {
      const res = await fetch(audioFile, { method: 'HEAD', cache: 'no-store' });
      if (res.ok && (res.headers.get('content-length') ?? '0') !== '3') {
        return speakWithAudio(audioFile, speed, onTimeUpdate, onEnd);
      }
    } catch {}
  }
  return speakTTS(text, speed, onEnd);
}

// Toca uma palavra isolada (para modal de token)
export function speakWord(audioUrl: string): void {
  const audio = new Audio(audioUrl);
  audio.play().catch(() => {});
}
