'use client';

import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import type { Listening, Timeline } from '@/lib/types';
import { Button } from './button';
import { Controls } from './controls';
import { speakerStyle, SungWords } from './karaoke';
import { useScene, useSceneKeys } from './use-scene';

interface Props {
  slug: string;
  timeline: Timeline;
  cast: Listening['cast'];
  colors: Record<string, string>;
}

export function ListeningPlayer({ slug, timeline, cast, colors }: Props) {
  const scene = useScene(slug, timeline);
  const [script, setScript] = useState(false);
  const { audio, stage, people, src, failed, playing, goTo } = scene;
  useSceneKeys(scene);

  return (
    <div className="rounded-lg border bg-card">
      <audio ref={audio} src={src} preload="auto" />

      <div ref={people} data-playing={playing} className="flex flex-wrap gap-x-10 gap-y-5 p-6">
        {Object.entries(cast).map(([id, person]) => (
          <div key={id} data-who={id} className="castmate flex items-center gap-3 transition-opacity" style={speakerStyle(colors[id])}>
            <i aria-hidden className="size-4 rounded-full bg-(--speaker)" />
            <span>
              <span className="block leading-tight font-semibold">{person.name}</span>
              <span className="block text-sm text-muted-foreground">{person.role}</span>
            </span>
          </div>
        ))}
      </div>

      <div className="border-t p-5">
        <Controls scene={scene} duration={timeline.duration}>
          <Button look="soft" aria-expanded={script} onClick={() => setScript(!script)}>
            {script ? <EyeOff /> : <Eye />}
            {script ? 'Hide script' : 'Show script'}
          </Button>
        </Controls>
        {failed && (
          <p role="alert" className="mt-4 text-center text-danger">
            The audio didn&apos;t load. Check that the app is still running, then reload the page.
          </p>
        )}
      </div>

      <div ref={stage} hidden={!script} className="relative max-h-[62dvh] overflow-y-auto border-t p-3">
        {timeline.lines.map((line, i) => (
          <button
            key={i}
            type="button"
            data-line={i}
            style={speakerStyle(colors[line.who])}
            onClick={() => goTo(i, true)}
            className="script-line grid w-full gap-x-5 rounded-md px-3 py-2.5 text-left text-lg sm:grid-cols-[7rem_1fr]"
          >
            <span className="text-sm leading-7 font-semibold text-(--speaker)">{cast[line.who].name}</span>
            <span>
              <SungWords line={line} />
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
