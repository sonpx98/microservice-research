import { getListening, getReading, isOwnPage, saveScore } from '@/lib/store';

export async function POST(request: Request) {
  if (!isOwnPage(request)) return Response.json({ error: 'Wrong origin' }, { status: 403 });
  const { kind, slug, score } = await request.json().catch(() => ({}));
  const lesson = typeof slug !== 'string' ? null : kind === 'reading' ? await getReading(slug) : kind === 'listening' ? await getListening(slug) : null;
  if (!lesson) return Response.json({ error: 'Unknown lesson' }, { status: 404 });
  const total = lesson.quiz.length;
  if (!Number.isInteger(score) || score < 0 || score > total) return Response.json({ error: 'Bad score' }, { status: 400 });
  await saveScore(`${kind}/${slug}`, score, total);
  return new Response(null, { status: 204 });
}
