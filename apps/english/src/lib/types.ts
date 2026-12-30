export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export type Level = (typeof LEVELS)[number];

export const LEVEL_NAMES: Record<Level, string> = {
  A1: 'Beginner',
  A2: 'Elementary',
  B1: 'Intermediate',
  B2: 'Upper intermediate',
  C1: 'Advanced',
  C2: 'Proficient',
};

export interface Question {
  question: string;
  options: string[];
  answer: number;
  explain: string;
}

export interface Reading {
  level: Level;
  topic: string;
  title: string;
  summary: string;
  paragraphs: string[];
  grammar: { point: string; quote: string; explain: string }[];
  vocab: { inText: string; word: string; meaning: string }[];
  natural: { written: string; spoken: string; note: string }[];
  quiz: Question[];
}

export interface Speaker {
  name: string;
  role: string;
  voice: string;
  /** Heard through a phone, loudspeaker or radio rather than in the room. */
  via?: string;
}

export interface Listening {
  level: Level;
  topic: string;
  title: string;
  scene: { place: string; where: string; summary: string };
  cast: Record<string, Speaker>;
  phrases: { phrase: string; meaning: string }[];
  quiz: Question[];
}

export interface Word {
  t: string;
  s: number;
  e: number;
}

export interface Line {
  who: string;
  text: string;
  start: number;
  end: number;
  words: Word[];
}

export interface Timeline {
  source: string;
  duration: number;
  lines: Line[];
}

/** One recording. `from` and `rate` say which part of the scene it was spoken over, so both can play together. */
export interface Take {
  id: string;
  file: string;
  at: string;
  from: number;
  rate: number;
  seconds: number;
}

export type Score = { score: number; total: number; at: string };

/** Men blue, women pink, as on a Vietnamese karaoke screen; the rest of a larger cast gets the remaining tokens. */
export function castColors(cast: Record<string, Speaker>): Record<string, string> {
  const pools = { m: ['--chart-1', '--chart-4', '--chart-3'], f: ['--chart-2', '--chart-5', '--chart-3'] };
  const used = { m: 0, f: 0 };
  // People in the room choose first, so an announcer never takes the lead's colour.
  const order = Object.entries(cast).sort(([, a], [, b]) => Number(Boolean(a.via)) - Number(Boolean(b.via)));
  return Object.fromEntries(
    order.map(([id, { voice }]) => {
      const sex = voice[1] === 'm' ? 'm' : 'f';
      return [id, `var(${pools[sex][used[sex]++ % 3]})`];
    }),
  );
}

export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
