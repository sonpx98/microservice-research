import type { ComponentProps } from 'react';
import { ChevronDown } from 'lucide-react';

/**
 * The only <select> in the app (lint enforces it). The browser's own arrow ignores padding and hugs the edge, so it is
 * switched off and ours sits exactly as far from the right edge as the text does from the left.
 */
export function Select({ className = '', ...props }: ComponentProps<'select'>) {
  return (
    <span className={`relative inline-flex ${className}`}>
      <select
        className="h-11 w-full appearance-none rounded-full border bg-card pr-10 pl-4 text-sm font-semibold text-foreground transition-colors hover:border-foreground disabled:opacity-45"
        {...props}
      />
      <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-[17px] size-4 -translate-y-1/2 text-muted-foreground" />
    </span>
  );
}
