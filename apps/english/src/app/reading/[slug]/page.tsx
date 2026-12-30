import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, Headphones } from 'lucide-react';
import { buttonClass } from '@/components/button';
import { Header } from '@/components/header';
import { Quiz } from '@/components/quiz';
import { Reader } from '@/components/reader';
import { getListening, getReading } from '@/lib/store';
import { LEVEL_NAMES } from '@/lib/types';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  return { title: (await getReading((await params).slug))?.title };
}

const H2 = ({ children }: { children: React.ReactNode }) => <h2 className="mb-6 text-2xl font-extrabold tracking-tight">{children}</h2>;

export default async function ReadingPage({ params }: Props) {
  const { slug } = await params;
  const [reading, listening] = await Promise.all([getReading(slug), getListening(slug)]);
  if (!reading) notFound();

  return (
    <>
      <Header active="reading" level={reading.level} />
      <main className="mx-auto max-w-2xl px-5 pt-8 pb-32">
        <Link href={`/reading?level=${reading.level}`} className="inline-flex items-center gap-1.5 py-2 text-sm font-semibold text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden /> {reading.level} {LEVEL_NAMES[reading.level]}
        </Link>
        <h1 className="mt-4 font-read text-4xl leading-tight font-semibold text-balance">{reading.title}</h1>
        <p className="mt-3 mb-10 text-lg text-muted-foreground">{reading.summary}</p>

        <Reader paragraphs={reading.paragraphs} vocab={reading.vocab} />

        <section className="mt-20">
          <H2>The grammar behind it</H2>
          <dl className="space-y-8">
            {reading.grammar.map((g) => (
              <div key={g.point}>
                <dt className="font-semibold" lang="vi">
                  {g.point}
                </dt>
                <dd className="mt-2 font-read text-lg">
                  <mark className="rounded-sm bg-highlight box-decoration-clone px-1 text-highlight-foreground">{g.quote}</mark>
                </dd>
                <dd className="mt-2 text-muted-foreground" lang="vi">
                  {g.explain}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="mt-20">
          <H2>Words to keep</H2>
          <dl className="grid gap-x-8 sm:grid-cols-2">
            {reading.vocab.map((v) => (
              <div key={v.word} className="border-b py-3">
                <dt className="font-semibold">{v.word}</dt>
                <dd className="text-muted-foreground" lang="vi">
                  {v.meaning}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="mt-20">
          <H2>What people really say</H2>
          <ul className="space-y-8">
            {reading.natural.map((n) => (
              <li key={n.written}>
                <p className="text-muted-foreground">{n.written}</p>
                <p className="mt-1 text-xl font-semibold">{n.spoken}</p>
                <p className="mt-2 text-muted-foreground" lang="vi">
                  {n.note}
                </p>
              </li>
            ))}
          </ul>
        </section>

        <section className="mt-20">
          <H2>Check yourself</H2>
          <Quiz kind="reading" slug={slug} questions={reading.quiz} />
        </section>

        {listening && (
          <section className="mt-20 rounded-lg border bg-card p-6">
            <p className="text-sm text-muted-foreground">The scene that goes with this text</p>
            <p className="mt-1 font-read text-2xl font-semibold">{listening.title}</p>
            <p className="mt-1 text-muted-foreground">{listening.scene.summary}</p>
            <Link href={`/listening/${slug}`} className={buttonClass('solid', 'md', 'mt-5')}>
              <Headphones /> Listen to it
            </Link>
          </section>
        )}
      </main>
    </>
  );
}
