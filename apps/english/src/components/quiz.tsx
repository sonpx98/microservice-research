'use client';

import { useState } from 'react';
import { Check, RotateCcw, X } from 'lucide-react';
import type { Question } from '@/lib/types';
import { Button } from './button';

/** All questions at once; each answers itself on click. The score is saved when the last one is answered. */
export function Quiz({ kind, slug, questions }: { kind: 'reading' | 'listening'; slug: string; questions: Question[] }) {
  const [picked, setPicked] = useState<(number | undefined)[]>([]);
  const [failed, setFailed] = useState(false);
  const answered = questions.filter((_, i) => picked[i] !== undefined).length;
  const scoreOf = (p: typeof picked) => questions.filter((q, i) => p[i] === q.answer).length;

  async function save(score: number) {
    setFailed(false);
    try {
      const res = await fetch('/api/progress', { method: 'POST', body: JSON.stringify({ kind, slug, score }) });
      if (!res.ok) throw new Error(String(res.status));
    } catch {
      setFailed(true);
    }
  }

  function pick(question: number, option: number) {
    const next = questions.map((_, i) => (i === question ? option : picked[i]));
    setPicked(next);
    if (next.every((p) => p !== undefined)) void save(scoreOf(next));
  }

  return (
    <div>
      <ol className="space-y-10">
        {questions.map((q, i) => {
          const mine = picked[i];
          return (
            <li key={q.question}>
              <p className="text-lg font-semibold">{q.question}</p>
              <div className="mt-3 grid gap-2">
                {q.options.map((option, o) => {
                  const state = mine === undefined ? 'open' : o === q.answer ? 'right' : o === mine ? 'wrong' : 'rest';
                  return (
                    <button
                      key={option}
                      type="button"
                      disabled={mine !== undefined}
                      onClick={() => pick(i, o)}
                      data-state={state}
                      className="flex items-center justify-between gap-4 rounded-lg border bg-card px-4 py-3 text-left transition-colors enabled:hover:border-foreground data-[state=rest]:opacity-55 data-[state=right]:border-success data-[state=right]:bg-success/10 data-[state=wrong]:border-danger data-[state=wrong]:bg-danger/10"
                    >
                      {option}
                      {state === 'right' && <Check className="size-5 shrink-0 text-success" aria-label="Correct answer" />}
                      {state === 'wrong' && <X className="size-5 shrink-0 text-danger" aria-label="Your answer" />}
                    </button>
                  );
                })}
              </div>
              {mine !== undefined && <p className="mt-3 text-muted-foreground">{q.explain}</p>}
            </li>
          );
        })}
      </ol>
      {answered === questions.length && (
        <div className="mt-10 flex flex-wrap items-center gap-4" role="status">
          <p className="text-lg font-semibold">
            {scoreOf(picked)} of {questions.length} correct
          </p>
          <Button onClick={() => setPicked([])}>
            <RotateCcw /> Try again
          </Button>
          {failed && (
            <p className="text-danger">
              Your score wasn&apos;t saved.{' '}
              <button type="button" className="font-semibold underline" onClick={() => save(scoreOf(picked))}>
                Save again
              </button>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
