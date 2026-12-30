import { getListening, isOwnPage, saveTake } from '@/lib/store';

const MAX_BYTES = 40 * 1024 * 1024;

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  if (!isOwnPage(request)) return Response.json({ error: 'Wrong origin' }, { status: 403 });
  if (!(await getListening(slug))) return Response.json({ error: 'Unknown lesson' }, { status: 404 });

  const type = request.headers.get('content-type') ?? '';
  const extension = type.startsWith('audio/webm') ? 'webm' : type.startsWith('audio/mp4') ? 'mp4' : null;
  if (!extension) return Response.json({ error: 'Send audio/webm or audio/mp4' }, { status: 415 });
  if (Number(request.headers.get('content-length')) > MAX_BYTES) return Response.json({ error: 'Recording too large' }, { status: 413 });

  const query = new URL(request.url).searchParams;
  const [from, rate, seconds] = ['from', 'rate', 'seconds'].map((k) => Number(query.get(k)));
  if (![from, rate, seconds].every(Number.isFinite) || from < -10 || rate < 0.25 || rate > 4 || seconds <= 0) {
    return Response.json({ error: 'from, rate and seconds are required' }, { status: 400 });
  }

  const audio = Buffer.from(await request.arrayBuffer());
  if (!audio.length) return Response.json({ error: 'Empty recording' }, { status: 400 });
  if (audio.length > MAX_BYTES) return Response.json({ error: 'Recording too large' }, { status: 413 });
  return Response.json(await saveTake(slug, audio, extension, { from, rate, seconds }), { status: 201 });
}
