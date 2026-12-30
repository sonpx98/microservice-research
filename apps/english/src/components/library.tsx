import Link from 'next/link';
import { Check } from 'lucide-react';
import { getListening, getProgress, getReading, getTakes, getTimeline, slugs } from '@/lib/store';
import { castColors, clock, LEVEL_NAMES, LEVELS, type Level } from '@/lib/types';
import { Header, type Kind } from './header';

interface Row {
  slug: string;
  level: Level;
  title: string;
  summary: string;
  meta: string;
  cast?: { name: string; color: string }[];
  done?: string;
}

const INTRO: Record<Kind, { title: string; text: string }> = {
  reading: { title: 'Reading', text: 'Short texts with the grammar, the words and what people would really say.' },
  listening: { title: 'Listening', text: 'Scenes with several people in a real place. Listen first, open the script after.' },
  shadowing: { title: 'Shadowing', text: 'Speak along with the scene while the words light up, then hear yourself back.' },
};

async function readingRow(slug: string): Promise<Omit<Row, 'done'> | null> {
  const r = await getReading(slug);
  if (!r) return null;
  const words = r.paragraphs.join(' ').split(/\s+/).length;
  return { slug, level: r.level, title: r.title, summary: r.summary, meta: `${r.topic} · ${words} words` };
}

async function sceneRow(slug: string): Promise<Omit<Row, 'done'> | null> {
  const [l, timeline] = await Promise.all([getListening(slug), getTimeline(slug)]);
  if (!l) return null;
  const colors = castColors(l.cast);
  return {
    slug,
    level: l.level,
    title: l.title,
    summary: l.scene.summary,
    meta: `${l.scene.where} · ${timeline ? clock(timeline.duration) : 'audio on its way'}`,
    cast: Object.entries(l.cast).map(([id, s]) => ({ name: s.name, color: colors[id] })),
  };
}

export async function Library({ kind, level }: { kind: Kind; level?: string }) {
  const [all, progress] = await Promise.all([slugs(), getProgress()]);
  const rows = (
    await Promise.all(
      all.map(async (slug): Promise<Row | null> => {
        const row = await (kind === 'reading' ? readingRow(slug) : sceneRow(slug));
        if (!row) return null;
        if (kind === 'shadowing') {
          const takes = (await getTakes(slug)).length;
          return { ...row, done: takes ? `${takes} ${takes === 1 ? 'take' : 'takes'}` : undefined };
        }
        const score = progress[`${kind}/${slug}`];
        return { ...row, done: score && `${score.score}/${score.total}` };
      }),
    )
  ).filter((r) => r !== null);

  const present = LEVELS.filter((l) => rows.some((r) => r.level === l));
  const chosen = present.find((l) => l === level);
  const { title, text } = INTRO[kind];

  return (
    <>
      <Header active={kind} level={chosen} />
      <main className="mx-auto max-w-5xl px-5 pt-10 pb-24">
        <h1 className="text-4xl font-extrabold tracking-tight">{title}</h1>
        <p className="mt-3 max-w-xl text-muted-foreground">{text}</p>

        <nav aria-label="Level" className="mt-8 flex flex-wrap gap-2">
          {[undefined, ...present].map((l) => (
            <Link
              key={l ?? 'all'}
              href={l ? `/${kind}?level=${l}` : `/${kind}`}
              aria-current={chosen === l ? 'true' : undefined}
              className="rounded-full border bg-card px-4 py-2 text-sm font-semibold transition-colors hover:border-foreground aria-[current=true]:border-primary aria-[current=true]:bg-primary aria-[current=true]:text-primary-foreground"
            >
              {l ?? 'All'}
              <span className="ml-2 font-normal opacity-75">{l ? rows.filter((r) => r.level === l).length : rows.length}</span>
            </Link>
          ))}
        </nav>

        {rows.length === 0 && (
          <p className="mt-12 rounded-lg border border-dashed p-8 text-muted-foreground">
            No lessons in the data folder yet. Run <code>pnpm --filter english lessons your-file.txt</code> to add some.
          </p>
        )}

        {present
          .filter((l) => !chosen || l === chosen)
          .map((l) => (
            <section key={l} className="mt-12">
              <h2 className="flex items-baseline gap-3 border-b-2 border-foreground pb-2">
                <span className="text-xl font-extrabold">{l}</span>
                <span className="text-sm text-muted-foreground">{LEVEL_NAMES[l]}</span>
              </h2>
              <ul>
                {rows
                  .filter((r) => r.level === l)
                  .map((r) => (
                    <li key={r.slug} className="border-b">
                      <Link href={`/${kind}/${r.slug}`} className="group grid gap-x-8 gap-y-1.5 py-5 sm:grid-cols-[1fr_auto]">
                        <span className="font-read text-xl font-semibold group-hover:text-primary">{r.title}</span>
                        {r.done && (
                          <span className="flex items-center gap-1.5 text-sm font-semibold text-success sm:justify-end">
                            <Check className="size-4" aria-hidden />
                            {r.done}
                          </span>
                        )}
                        <span className="max-w-2xl text-muted-foreground sm:col-start-1">{r.summary}</span>
                        <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground sm:col-start-1">
                          {r.cast?.map((c) => (
                            <span key={c.name} className="flex items-center gap-1.5 font-medium text-foreground">
                              <i className="size-2 rounded-full bg-(--speaker)" style={{ '--speaker': c.color } as React.CSSProperties} aria-hidden />
                              {c.name}
                            </span>
                          ))}
                          <span>{r.meta}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
              </ul>
            </section>
          ))}
      </main>
    </>
  );
}
