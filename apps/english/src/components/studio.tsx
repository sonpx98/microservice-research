'use client';

import Link from 'next/link';
import { useCallback, useRef, useState } from 'react';
import { ArrowLeft, Mic, Square, Trash2 } from 'lucide-react';
import type { Listening, Take, Timeline } from '@/lib/types';
import { clock } from '@/lib/types';
import { Button, buttonClass, IconButton } from './button';
import { Controls } from './controls';
import { speakerStyle, SungWords } from './karaoke';
import { useRecorder } from './use-recorder';
import { useScene, useSceneKeys } from './use-scene';

interface Props {
  slug: string;
  title: string;
  timeline: Timeline;
  cast: Listening['cast'];
  colors: Record<string, string>;
  initialTakes: Take[];
}

type Mode = 'me' | 'both';

export function Studio({ slug, title, timeline, cast, colors, initialTakes }: Props) {
  const scene = useScene(slug, timeline, true);
  const { audio, stage, src, failed, goTo, line, setRate, setRepeat, setVolume, cueAt, seek, play } = scene;
  const [takes, setTakes] = useState(initialTakes);
  const [hearing, setHearing] = useState<{ id: string; mode: Mode } | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const voice = useRef<HTMLAudioElement>(null);
  const list = useRef<HTMLElement>(null);

  const onSaved = useCallback((take: Take) => {
    setTakes((all) => [take, ...all]);
    list.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, []);
  const recorder = useRecorder(slug, scene, onSaved);
  const { phase, notice, meter } = recorder;
  const busy = phase !== 'idle';
  const locked = busy || hearing !== null;
  useSceneKeys(scene, !locked);

  function record() {
    setRepeat(false);
    // From the top, or with a second of run-up when the learner has picked a line.
    void recorder.start(line <= 0 ? 0 : Math.max(0, timeline.lines[line].start - 1));
  }

  const quiet = useCallback(() => {
    voice.current!.pause();
    audio.current!.pause();
    setVolume(1);
    setHearing(null);
  }, [audio, setVolume]);

  /** The scene always runs underneath, so the words keep moving; for "me" it is only muted. */
  async function hear(take: Take, mode: Mode) {
    quiet();
    setProblem(null);
    setRepeat(false);
    setHearing({ id: take.id, mode });
    const mine = voice.current!;
    setRate(take.rate);
    setVolume(mode === 'me' ? 0 : 0.45);
    cueAt(Math.max(0, take.from));
    const sceneTime = () => take.from + mine.currentTime * take.rate;
    mine.src = `/api/takes/${slug}/${take.id}`;
    try {
      await mine.play();
      // `from` is slightly negative when the microphone opened before the scene began
      const wait = -sceneTime() / take.rate;
      if (wait > 0) await new Promise((done) => setTimeout(done, wait * 1000));
      if (mine.paused) return;
      seek(sceneTime());
      await play();
      if (Math.abs(sceneTime() - audio.current!.currentTime) > 0.05) seek(sceneTime());
    } catch (error) {
      if ((error as Error).name === 'AbortError') return;
      quiet();
      setProblem("This take couldn't be played.");
    }
  }

  async function remove(take: Take) {
    if (hearing?.id === take.id) quiet();
    const res = await fetch(`/api/takes/${slug}/${take.id}`, { method: 'DELETE' }).catch(() => null);
    setDeleting(null);
    if (res?.ok) setTakes((all) => all.filter((t) => t.id !== take.id));
    else setProblem("The take couldn't be deleted. Try again.");
  }

  return (
    <div data-theme="stage" className="min-h-dvh bg-background text-foreground lg:grid lg:h-dvh lg:grid-cols-[1fr_20rem]">
      <audio ref={audio} src={src} preload="auto" />
      <audio ref={voice} onEnded={quiet} />

      <main className="flex h-dvh min-w-0 flex-col">
        <div className="flex items-center gap-3 px-3 pt-3 sm:px-6 sm:pt-5">
          <Link href="/shadowing" aria-label="Back to shadowing" className={buttonClass('bare', 'icon')}>
            <ArrowLeft />
          </Link>
          <h1 className="truncate font-semibold">{title}</h1>
        </div>

        <div ref={stage} className="stage-fade relative min-h-0 flex-1 overflow-y-auto px-4 [scrollbar-width:none]">
          <div className="mx-auto max-w-4xl py-[34dvh] text-center">
            {timeline.lines.map((l, i) => (
              <button
                key={i}
                type="button"
                data-line={i}
                disabled={locked}
                style={speakerStyle(colors[l.who])}
                onClick={() => goTo(i, true)}
                className="stage-line block w-full py-4 disabled:cursor-default"
              >
                <span className="mb-1.5 flex items-center justify-center gap-4 text-base font-semibold text-(--speaker) sm:text-lg">
                  <span className="cue" aria-hidden>
                    <i />
                    <i />
                    <i />
                  </span>
                  {cast[l.who].name}
                  <span className="cue invisible" aria-hidden>
                    <i />
                    <i />
                    <i />
                  </span>
                </span>
                <span className="text-[clamp(1.6rem,3.5vw,2.9rem)] leading-[1.3] font-extrabold text-balance">
                  <SungWords line={l} />
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="mx-auto w-full max-w-3xl px-4 pt-2 pb-5">
          {(notice || problem || failed) && (
            <p role="alert" className="mb-3 text-center font-medium text-warning">
              {failed ? "The audio didn't load. Check that the app is still running, then reload the page." : (notice ?? problem)}
            </p>
          )}
          <Controls scene={scene} duration={timeline.duration} locked={locked}>
            {phase === 'unsaved' ? (
              <>
                <Button look="solid" onClick={recorder.retry}>
                  Save again
                </Button>
                <Button look="bare" onClick={recorder.discard}>
                  Throw away
                </Button>
              </>
            ) : phase === 'recording' ? (
              <Button look="solid" onClick={recorder.stop} className="min-w-36">
                <Square fill="currentColor" className="!size-4" /> Stop
                <span className="h-1.5 w-10 overflow-hidden rounded-full bg-primary-foreground/25" aria-hidden>
                  <span ref={meter} className="meter block h-full bg-primary-foreground" />
                </span>
              </Button>
            ) : (
              <Button look="solid" disabled={locked} onClick={record} className="min-w-36">
                <Mic /> {phase === 'starting' ? 'Starting' : phase === 'saving' ? 'Saving' : 'Record'}
              </Button>
            )}
          </Controls>
          <p className="mt-3 text-center text-sm text-muted-foreground">Wear headphones, or the microphone will pick up the scene as well.</p>
        </div>
      </main>

      <aside ref={list} aria-label="Your takes" className="border-t p-5 lg:overflow-y-auto lg:border-t-0 lg:border-l">
        <h2 className="text-lg font-semibold">Your takes</h2>
        {takes.length === 0 && (
          <p className="mt-2 text-muted-foreground">Press Record and speak along with the words. Your takes are kept here so you can hear yourself improve.</p>
        )}
        <ul className="mt-3">
          {takes.map((take) => {
            const active = hearing?.id === take.id ? hearing.mode : null;
            return (
              <li key={take.id} className="border-b py-4">
                <p className="flex items-baseline justify-between gap-3">
                  <span className="font-semibold" suppressHydrationWarning>
                    {new Date(take.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                  </span>
                  <span className="text-sm text-muted-foreground tabular-nums">
                    {clock(take.seconds)}
                    {take.rate !== 1 && ` at ${take.rate}×`}
                  </span>
                </p>
                {deleting === take.id ? (
                  <div className="mt-2 flex flex-wrap items-center gap-1">
                    <span className="mr-auto text-sm">Delete this take for good?</span>
                    <Button look="solid" small onClick={() => remove(take)}>
                      Delete
                    </Button>
                    <Button look="bare" small onClick={() => setDeleting(null)}>
                      Keep
                    </Button>
                  </div>
                ) : (
                  <div className="mt-2 flex items-center gap-1.5">
                    {(['me', 'both'] as const).map((mode) => (
                      <Button key={mode} small disabled={busy} aria-pressed={active === mode} onClick={() => (active === mode ? quiet() : hear(take, mode))}>
                        {active === mode ? 'Stop' : mode === 'me' ? 'Just me' : 'With the scene'}
                      </Button>
                    ))}
                    <IconButton label="Delete take" small className="ml-auto" disabled={busy} onClick={() => setDeleting(take.id)}>
                      <Trash2 className="!size-4" />
                    </IconButton>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </aside>
    </div>
  );
}
