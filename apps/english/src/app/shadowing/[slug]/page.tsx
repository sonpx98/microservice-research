import { notFound } from 'next/navigation';
import { Header } from '@/components/header';
import { Rendering } from '@/components/rendering';
import { Studio } from '@/components/studio';
import { getListening, getTakes, getTimeline } from '@/lib/store';
import { castColors } from '@/lib/types';

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  return { title: (await getListening((await params).slug))?.title };
}

export default async function ShadowingPage({ params }: Props) {
  const { slug } = await params;
  const [lesson, timeline, takes] = await Promise.all([getListening(slug), getTimeline(slug), getTakes(slug)]);
  if (!lesson) notFound();
  if (!timeline) {
    return (
      <>
        <Header active="shadowing" level={lesson.level} />
        <main className="mx-auto max-w-3xl px-5 py-12">
          <h1 className="mb-6 font-read text-4xl font-semibold">{lesson.title}</h1>
          <Rendering />
        </main>
      </>
    );
  }
  return <Studio slug={slug} title={lesson.title} timeline={timeline} cast={lesson.cast} colors={castColors(lesson.cast)} initialTakes={takes} />;
}
