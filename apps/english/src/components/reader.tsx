'use client';

import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { Reading } from '@/lib/types';
import { IconButton } from './button';

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The text itself. Tapping a marked word shows its meaning at the bottom of the screen, like a subtitle. */
export function Reader({ paragraphs, vocab }: Pick<Reading, 'paragraphs' | 'vocab'>) {
  const [open, setOpen] = useState<Reading['vocab'][number] | null>(null);
  const longestFirst = [...vocab].sort((a, b) => b.inText.length - a.inText.length);
  const pattern = new RegExp(`(?<!\\w)(${longestFirst.map((v) => escape(v.inText)).join('|')})(?!\\w)`, 'g');

  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    addEventListener('keydown', close);
    return () => removeEventListener('keydown', close);
  }, [open]);

  return (
    <>
      <div className="space-y-6 font-read text-[1.1875rem] leading-[1.75]">
        {paragraphs.map((p) => (
          <p key={p}>
            {p.split(pattern).map((part, i) => {
              const word = i % 2 ? vocab.find((v) => v.inText === part) : undefined;
              if (!word) return part;
              return (
                <button
                  key={i}
                  type="button"
                  aria-expanded={open === word}
                  onClick={() => setOpen(open === word ? null : word)}
                  className="inline cursor-help rounded-sm text-left underline decoration-info decoration-dotted decoration-2 underline-offset-4 hover:bg-highlight hover:text-highlight-foreground aria-expanded:bg-highlight aria-expanded:text-highlight-foreground"
                >
                  {part}
                </button>
              );
            })}
          </p>
        ))}
      </div>
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-10 flex justify-center px-4">
        {open && (
          <div className="pointer-events-auto flex max-w-lg items-center gap-3 rounded-lg bg-foreground py-2 pr-2 pl-5 text-background">
            <p>
              <strong className="font-semibold">{open.word}</strong>
              <span className="ml-3" lang="vi">
                {open.meaning}
              </span>
            </p>
            <IconButton label="Close" onClick={() => setOpen(null)} className="text-background hover:bg-background/15 hover:text-background">
              <X />
            </IconButton>
          </div>
        )}
      </div>
    </>
  );
}
