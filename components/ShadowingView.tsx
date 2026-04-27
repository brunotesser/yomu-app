'use client';
import { useState, useRef } from 'react';
import { Mic, MicOff, Play, Square } from 'lucide-react';
import { Button } from './ui';
import { speakAuto } from '@/lib/audio';
import type { Sentence } from '@/lib/storage';

type Phase = 'idle' | 'playing' | 'waiting' | 'recording' | 'playback';

export default function ShadowingView({
  sentence, speed, onClose,
}: {
  sentence: Sentence;
  speed: number;
  onClose: () => void;
}) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [recordingBlob, setRecordingBlob] = useState<Blob | null>(null);
  const mediaRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const stopRef = useRef<(() => void) | null>(null);

  async function playOriginal() {
    setPhase('playing');
    const stop = await speakAuto(
      sentence.japanese,
      sentence.audioFile,
      speed,
      undefined,
      () => setPhase('waiting')
    );
    stopRef.current = stop;
  }

  async function startRecording() {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = e => chunksRef.current.push(e.data);
      mr.onstop = () => {
        const blob = new Blob(chunksRef.current, { type: 'audio/webm' });
        setRecordingBlob(blob);
        stream.getTracks().forEach(t => t.stop());
        setPhase('playback');
      };
      mr.start();
      mediaRef.current = mr;
      setPhase('recording');
    } catch {
      setPhase('waiting');
    }
  }

  function stopRecording() {
    mediaRef.current?.stop();
  }

  function playRecording() {
    if (!recordingBlob) return;
    const url = URL.createObjectURL(recordingBlob);
    const a = new Audio(url);
    a.play();
  }

  function reset() {
    stopRef.current?.();
    setPhase('idle');
    setRecordingBlob(null);
  }

  return (
    <div className="flex flex-col gap-6 p-4">
      <div className="text-center">
        <p className="text-2xl font-jp leading-relaxed">{sentence.japanese}</p>
        <p className="text-sm text-stone-500 dark:text-stone-400 mt-2 italic">{sentence.translation}</p>
      </div>

      <div className="flex flex-col items-center gap-3">
        {phase === 'idle' && (
          <Button onClick={playOriginal}>
            <Play className="w-4 h-4" /> Ouvir frase
          </Button>
        )}

        {phase === 'playing' && (
          <div className="flex items-center gap-2 text-stone-500 animate-pulse-slow">
            <Play className="w-4 h-4" /> Tocando...
          </div>
        )}

        {phase === 'waiting' && (
          <div className="flex flex-col items-center gap-3">
            <p className="text-sm text-stone-500">Sua vez! Repita em voz alta.</p>
            <div className="flex gap-2">
              <Button onClick={startRecording}>
                <Mic className="w-4 h-4" /> Gravar
              </Button>
              <Button variant="ghost" onClick={playOriginal}>
                <Play className="w-4 h-4" /> Ouvir de novo
              </Button>
            </div>
          </div>
        )}

        {phase === 'recording' && (
          <div className="flex flex-col items-center gap-3">
            <div className="flex items-center gap-2 text-red-500 animate-pulse-slow">
              <Mic className="w-5 h-5" /> Gravando...
            </div>
            <Button variant="danger" onClick={stopRecording}>
              <Square className="w-4 h-4" /> Parar
            </Button>
          </div>
        )}

        {phase === 'playback' && (
          <div className="flex flex-col items-center gap-3">
            <p className="text-sm text-stone-500">Ouça como ficou!</p>
            <div className="flex gap-2">
              <Button onClick={playRecording}>
                <Play className="w-4 h-4" /> Minha voz
              </Button>
              <Button variant="ghost" onClick={playOriginal}>
                <Play className="w-4 h-4" /> Original
              </Button>
              <Button variant="ghost" onClick={reset}>
                <MicOff className="w-4 h-4" /> Recomeçar
              </Button>
            </div>
          </div>
        )}
      </div>

      <div className="flex justify-end">
        <Button variant="ghost" size="sm" onClick={onClose}>Fechar</Button>
      </div>
    </div>
  );
}
