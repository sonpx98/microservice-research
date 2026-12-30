import Link from 'next/link';

export const KINDS = ['reading', 'listening', 'shadowing'] as const;
export type Kind = (typeof KINDS)[number];

const LABELS: Record<Kind, string> = { reading: 'Reading', listening: 'Listening', shadowing: 'Shadowing' };

export function Header({ active, level }: { active?: Kind; level?: string }) {
  return (
    <header className="border-b">
      <nav aria-label="Main" className="mx-auto flex h-16 max-w-5xl items-center gap-1 px-3 sm:gap-2 sm:px-5">
        {KINDS.map((kind) => (
          <Link
            key={kind}
            href={level ? `/${kind}?level=${level}` : `/${kind}`}
            aria-current={active === kind ? 'page' : undefined}
            className="rounded-full px-3.5 py-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:bg-foreground aria-[current=page]:text-background sm:px-4"
          >
            {LABELS[kind]}
          </Link>
        ))}
      </nav>
    </header>
  );
}
