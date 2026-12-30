'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Take } from '@/lib/types';
import type { Scene } from './use-scene';

const FORMATS = ['audio/webm;codecs=opus', 'audio/mp4'];

type Phase = 'idle' | 'starting' | 'recording' | 'saving' | 'unsaved';
interface Pending {
  blob: Blob;
  query: string;
}

function explain(error: unknown) {
  switch ((error as Error).name) {
    case 'NotAllowedError':
      return 'The browser is blocking the microphone. Allow it for this page in the address bar, then try again.';
    case 'NotFoundError':
      return 'No microphone found. Plug one in, then try again.';
    case 'NotReadableError':
      return 'Another app is using the microphone. Close it, then try again.';
    default:
      return `The recording couldn't start (${(error as Error).message}).`;
  }
}

/** Records the microphone while the scene plays, and uploads the result as a take. */
export function useRecorder(slug: string, { audio, cueAt }: Pick<Scene, 'audio' | 'cueAt'>, onSaved: (take: Take) => void) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [notice, setNotice] = useState<string | null>(null);
  const meter = useRef<HTMLSpanElement>(null);
  const pending = useRef<Pending | null>(null);
  const stopNow = useRef<(() => void) | null>(null);
  const busy = useRef(false);

  const upload = useCallback(async () => {
    const { blob, query } = pending.current!;
    setPhase('saving');
    try {
      const res = await fetch(`/api/takes/${slug}?${query}`, { method: 'POST', headers: { 'Content-Type': blob.type }, body: blob });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? res.statusText);
      onSaved(await res.json());
      pending.current = null;
      setPhase('idle');
    } catch (error) {
      setNotice(`Your take isn't saved yet (${(error as Error).message}). It's still here, so you can try again.`);
      setPhase('unsaved');
    }
  }, [onSaved, slug]);

  const start = useCallback(
    async (from: number) => {
      if (busy.current) return;
      busy.current = true;
      setNotice(null);
      setPhase('starting');
      const el = audio.current!;
      let stream: MediaStream | undefined;
      let context: AudioContext | undefined;
      try {
        if (!navigator.mediaDevices) throw new Error('open the app at http://localhost:5007, browsers only allow the microphone there');
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        const recorder = new MediaRecorder(stream, { mimeType: FORMATS.find((f) => MediaRecorder.isTypeSupported(f)), audioBitsPerSecond: 96_000 });

        context = new AudioContext();
        const analyser = context.createAnalyser();
        context.createMediaStreamSource(stream).connect(analyser);
        const samples = new Float32Array(analyser.fftSize);

        const chunks: Blob[] = [];
        const rate = el.playbackRate;
        let began = 0;
        let sceneAtZero = from; // scene time that matches the first sample of the recording
        let aligned = false;
        let peak = 0;
        let frame = 0;

        const watch = () => {
          analyser.getFloatTimeDomainData(samples);
          const level = Math.max(...samples.map(Math.abs));
          peak = Math.max(peak, level);
          meter.current?.style.setProperty('--level', String(Math.min(1, level * 1.6)));
          if (!aligned && began && el.currentTime > from + 0.2) {
            sceneAtZero = el.currentTime - ((performance.now() - began) / 1000) * rate;
            aligned = true;
          }
          frame = requestAnimationFrame(watch);
        };

        const finish = () => {
          if (recorder.state !== 'inactive') recorder.stop();
        };
        const onEnded = () => setTimeout(finish, 700); // let the last word ring out
        const cleanUp = () => {
          cancelAnimationFrame(frame);
          el.removeEventListener('ended', onEnded);
          el.removeEventListener('pause', onPause);
          stream!.getTracks().forEach((track) => track.stop());
          void context!.close();
          stopNow.current = null;
          busy.current = false;
        };
        // Headphone buttons and the system can pause the scene; a take with a hole in it can't be lined up.
        const onPause = () => {
          if (!el.ended) finish();
        };

        recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
        recorder.onstart = () => {
          began = performance.now();
        };
        recorder.onstop = () => {
          const seconds = (performance.now() - began) / 1000;
          el.pause();
          cleanUp();
          if (!chunks.length || seconds < 1) {
            setNotice('That was too short to keep.');
            setPhase('idle');
            return;
          }
          if (peak < 0.02) setNotice('Saved, but we barely heard you. Check that the right microphone is on.');
          pending.current = {
            blob: new Blob(chunks, { type: recorder.mimeType }),
            query: new URLSearchParams({ from: sceneAtZero.toFixed(3), rate: String(rate), seconds: seconds.toFixed(2) }).toString(),
          };
          void upload();
        };
        stream.getAudioTracks()[0].onended = finish; // unplugged: keep what we have

        cueAt(from);
        recorder.start(1000);
        await el.play();
        el.addEventListener('ended', onEnded);
        el.addEventListener('pause', onPause);
        stopNow.current = finish;
        watch();
        setPhase('recording');
      } catch (error) {
        stream?.getTracks().forEach((track) => track.stop());
        void context?.close();
        el.pause();
        busy.current = false;
        setNotice(explain(error));
        setPhase('idle');
      }
    },
    [audio, cueAt, upload],
  );

  const stop = useCallback(() => stopNow.current?.(), []);
  const discard = useCallback(() => {
    pending.current = null;
    setNotice(null);
    setPhase('idle');
  }, []);

  useEffect(() => {
    if (phase === 'idle') return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [phase]);

  // Leaving the page through a link ends the take and still saves it.
  useEffect(() => () => stopNow.current?.(), []);

  return { phase, notice, meter, start, stop, retry: upload, discard };
}
