'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Timeline } from '@/lib/types';

/** Index of the line being said at t: the last one that has started. -1 before the first. */
export function lineAt(lines: Timeline['lines'], t: number) {
  let i = lines.length - 1;
  while (i >= 0 && lines[i].start > t) i--;
  return i;
}

const PAUSE = 1.5; // a gap this long gets the three-light cue

/**
 * Plays one scene and keeps the words on screen in step with it.
 *
 * `stage` holds one [data-line] element per line with a .sung span per word, `people` holds one [data-who] per
 * speaker. Both are painted straight from the audio clock on every frame, without going through React.
 */
export function useScene(slug: string, timeline: Timeline, startClean = false) {
  const audio = useRef<HTMLAudioElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const people = useRef<HTMLDivElement>(null);
  const loop = useRef<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [line, setLine] = useState(-1);
  const [time, setTime] = useState(0);
  const [rate, setRateState] = useState(1);
  const [clean, setCleanState] = useState(startClean);
  const [repeat, setRepeatState] = useState(false);
  const [failed, setFailed] = useState(false);
  const { lines } = timeline;

  useEffect(() => {
    const el = audio.current!;
    let frame = 0;
    let shown = -2;

    function paint() {
      const looping = loop.current === null ? null : lines[loop.current];
      if (looping && !el.paused && el.currentTime > looping.end + 0.3) el.currentTime = Math.max(0, looping.start - 0.15);

      const t = el.currentTime;
      const now = lineAt(lines, t);
      const nodes = stage.current?.querySelectorAll<HTMLElement>('[data-line]');
      if (nodes) {
        if (now !== shown) {
          nodes.forEach((node, i) => {
            node.dataset.state = i < now ? 'past' : i === now ? 'now' : 'next';
            node.querySelectorAll<HTMLElement>('.sung').forEach((w) => w.style.removeProperty('--p'));
          });
          const node = nodes[Math.max(0, now)];
          const box = stage.current!;
          box.scrollTo({ top: node.offsetTop - (box.clientHeight - node.offsetHeight) / 2, behavior: shown === -2 ? 'instant' : 'smooth' });
        }
        if (now >= 0) {
          nodes[now].querySelectorAll<HTMLElement>('.sung').forEach((w, i) => {
            const { s, e } = lines[now].words[i];
            w.style.setProperty('--p', String(Math.min(1, Math.max(0, (t - s) / Math.max(0.05, e - s)))));
          });
        }
        const next = lines[now + 1];
        if (next) {
          const quietSince = now < 0 ? 0 : lines[now].end;
          const left = Math.ceil(next.start - t);
          const cue = next.start - quietSince >= PAUSE && t > quietSince && left <= 3;
          if (cue) nodes[now + 1].dataset.count = String(left);
          else delete nodes[now + 1].dataset.count;
        }
        if (now >= 0) delete nodes[now].dataset.count;
      }
      people.current?.querySelectorAll<HTMLElement>('[data-who]').forEach((p) => {
        p.toggleAttribute('data-speaking', lines.some((l) => l.who === p.dataset.who && t >= l.start && t <= l.end));
      });
      if (now !== shown) {
        shown = now;
        setLine(now);
      }
    }

    function run() {
      paint();
      frame = requestAnimationFrame(run);
    }
    const onPlay = () => {
      setPlaying(true);
      cancelAnimationFrame(frame);
      run();
    };
    const onStop = () => {
      setPlaying(false);
      cancelAnimationFrame(frame);
      paint();
    };
    const onTime = () => {
      setTime(el.currentTime);
      if (el.paused) paint();
    };
    const onError = () => setFailed(true);
    const onReady = () => setFailed(false);

    el.addEventListener('play', onPlay);
    el.addEventListener('pause', onStop);
    el.addEventListener('ended', onStop);
    el.addEventListener('timeupdate', onTime);
    el.addEventListener('seeked', onTime);
    el.addEventListener('error', onError);
    el.addEventListener('loadedmetadata', onReady);
    paint();
    return () => {
      cancelAnimationFrame(frame);
      el.removeEventListener('play', onPlay);
      el.removeEventListener('pause', onStop);
      el.removeEventListener('ended', onStop);
      el.removeEventListener('timeupdate', onTime);
      el.removeEventListener('seeked', onTime);
      el.removeEventListener('error', onError);
      el.removeEventListener('loadedmetadata', onReady);
    };
  }, [lines]);

  const play = useCallback(async () => {
    try {
      await audio.current!.play();
    } catch (error) {
      // AbortError only means a pause or a new source came first
      if ((error as Error).name !== 'AbortError') setFailed(true);
    }
  }, []);

  /** Stop and wait at t. */
  const cueAt = useCallback((t: number) => {
    audio.current!.pause();
    audio.current!.currentTime = t;
  }, []);

  /** 0 mutes. Muting is separate because iOS ignores volume. */
  const setVolume = useCallback((volume: number) => {
    audio.current!.muted = volume === 0;
    audio.current!.volume = volume;
  }, []);

  const toggle = useCallback(() => {
    if (audio.current!.paused) void play();
    else audio.current!.pause();
  }, [play]);

  const goTo = useCallback(
    (index: number, andPlay = false) => {
      const i = Math.min(lines.length - 1, Math.max(0, index));
      if (loop.current !== null) loop.current = i;
      audio.current!.currentTime = lines[i].start + 0.01;
      if (andPlay) void play();
    },
    [lines, play],
  );

  const seek = useCallback(
    (t: number) => {
      audio.current!.currentTime = t;
      if (loop.current !== null) loop.current = Math.max(0, lineAt(lines, t));
    },
    [lines],
  );

  const setRate = useCallback((r: number) => {
    audio.current!.playbackRate = r;
    setRateState(r);
  }, []);

  const setRepeat = useCallback(
    (on: boolean) => {
      loop.current = on ? Math.max(0, lineAt(lines, audio.current!.currentTime)) : null;
      setRepeatState(on);
    },
    [lines],
  );

  /** Same timeline, two mixes: swap the file and carry on from the same moment. */
  const setClean = useCallback(
    (on: boolean) => {
      const el = audio.current!;
      const { currentTime, paused, playbackRate } = el;
      el.addEventListener(
        'loadedmetadata',
        () => {
          el.currentTime = currentTime;
          el.playbackRate = playbackRate;
          if (!paused) void play();
        },
        { once: true },
      );
      el.src = `/media/${slug}/${on ? 'clean' : 'scene'}.mp3`;
      setCleanState(on);
    },
    [play, slug],
  );

  return {
    audio, stage, people, playing, line, time, rate, clean, repeat, failed,
    src: `/media/${slug}/${startClean ? 'clean' : 'scene'}.mp3`,
    play, cueAt, setVolume, toggle, goTo, seek, setRate, setRepeat, setClean,
  };
}

export type Scene = ReturnType<typeof useScene>;

/** Space plays and pauses, left and right move by line. Left alone while a control has the keyboard. */
export function useSceneKeys({ toggle, goTo, line }: Scene, enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest('button, a, input, select, summary')) return;
      if (e.key === ' ') toggle();
      else if (e.key === 'ArrowLeft') goTo(line - 1);
      else if (e.key === 'ArrowRight') goTo(line + 1);
      else return;
      e.preventDefault();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [enabled, goTo, line, toggle]);
}
