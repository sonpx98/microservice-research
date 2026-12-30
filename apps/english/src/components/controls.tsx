'use client';

import { Pause, Play, Repeat1, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { clock } from '@/lib/types';
import { IconButton } from './button';
import { Select } from './select';
import type { Scene } from './use-scene';

const RATES = [0.6, 0.75, 0.9, 1, 1.15, 1.3];

/** Transport for a scene. `locked` while recording: the take is only useful if it runs straight through. */
export function Controls({ scene, duration, locked, children }: { scene: Scene; duration: number; locked?: boolean; children?: React.ReactNode }) {
  const { playing, line, time, rate, clean, repeat, toggle, goTo, seek, setRate, setRepeat, setClean } = scene;
  return (
    <div>
      <div className="flex items-center gap-3 text-sm text-muted-foreground tabular-nums">
        <span>{clock(time)}</span>
        <input
          type="range"
          aria-label="Position"
          aria-valuetext={clock(time)}
          className="h-6 min-w-0 flex-1"
          min={0}
          max={duration}
          step={0.1}
          value={Math.min(time, duration)}
          disabled={locked}
          onChange={(e) => seek(Number(e.target.value))}
        />
        <span>{clock(duration)}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-1 sm:gap-2">
        <IconButton label="Previous line" disabled={locked} onClick={() => goTo(line - 1)}>
          <SkipBack />
        </IconButton>
        <IconButton label={playing ? 'Pause' : 'Play'} look="solid" disabled={locked} onClick={toggle}>
          {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
        </IconButton>
        <IconButton label="Next line" disabled={locked} onClick={() => goTo(line + 1)}>
          <SkipForward />
        </IconButton>
        <IconButton label="Repeat this line" aria-pressed={repeat} disabled={locked} onClick={() => setRepeat(!repeat)} className="aria-pressed:bg-accent aria-pressed:text-primary">
          <Repeat1 />
        </IconButton>
        <IconButton
          label={clean ? 'Turn background sound on' : 'Turn background sound off'}
          disabled={locked}
          onClick={() => setClean(!clean)}
        >
          {clean ? <VolumeX /> : <Volume2 />}
        </IconButton>
        <Select
          aria-label="Speed"
          value={rate}
          disabled={locked}
          onChange={(e) => setRate(Number(e.target.value))}
        >
          {RATES.map((r) => (
            <option key={r} value={r}>
              {r}×
            </option>
          ))}
        </Select>
        {children}
      </div>
    </div>
  );
}
