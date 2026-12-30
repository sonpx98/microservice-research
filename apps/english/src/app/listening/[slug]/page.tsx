import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, BookOpen, Mic } from 'lucide-react';
import { buttonClass } from '@/components/button';
import { Header } from '@/components/header';
import { ListeningPlayer } from '@/components/listening-player';
import { Quiz } from '@/components/quiz';
import { Rendering } from '@/components/rendering';
import { getListening, getReading, getTimeline } from '@/lib/store';
import { castColors, LEVEL_NAMES } from '@/lib/types';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  return { title: (await getListening((await params).slug))?.title };
}

export default async function ListeningPage({ params }: Props) {
  const { slug } = await params;
  const [lesson, timeline, reading] = await Promise.all([getListening(slug), getTimeline(slug), getReading(slug)]);
  if (!lesson) notFound();

  return (
    <>
      <Header active="listening" level={lesson.level} />
      <main className="mx-auto max-w-3xl px-5 pt-8 pb-32">
        <Link href={`/listening?level=${lesson.level}`} className="inline-flex items-center gap-1.5 py-2 text-sm font-semibold text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden /> {lesson.level} {LEVEL_NAMES[lesson.level]}
        </Link>
        <h1 className="mt-4 font-read text-4xl leading-tight font-semibold text-balance">{lesson.title}</h1>
        <p className="mt-3 text-lg">{lesson.scene.summary}</p>
        <p className="mt-1 mb-8 text-muted-foreground">{lesson.scene.where}</p>

        {timeline ? <ListeningPlayer slug={slug} timeline={timeline} cast={lesson.cast} colors={castColors(lesson.cast)} /> : <Rendering />}

        <section className="mt-16">
          <h2 className="mb-6 text-2xl font-extrabold tracking-tight">What did you catch?</h2>
          <Quiz kind="listening" slug={slug} questions={lesson.quiz} />
        </section>

        <section className="mt-20">
          <h2 className="mb-4 text-2xl font-extrabold tracking-tight">Phrases from the scene</h2>
          <dl>
            {lesson.phrases.map((p) => (
              <div key={p.phrase} className="grid gap-x-8 border-b py-3 sm:grid-cols-2">
                <dt className="font-semibold">{p.phrase}</dt>
                <dd className="text-muted-foreground" lang="vi">
                  {p.meaning}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <div className="mt-16 flex flex-wrap gap-3">
          <Link href={`/shadowing/${slug}`} className={buttonClass('solid')}>
            <Mic /> Speak along with it
          </Link>
          {reading && (
            <Link href={`/reading/${slug}`} className={buttonClass('soft')}>
              <BookOpen /> Read “{reading.title}”
            </Link>
          )}
        </div>
      </main>
    </>
  );
}
