import { deleteTake, getTake, isOwnPage, sendAudio, takePath } from '@/lib/store';

type Context = { params: Promise<{ slug: string; id: string }> };

export async function GET(request: Request, { params }: Context) {
  const { slug, id } = await params;
  const take = await getTake(slug, id);
  if (!take) return new Response('Not found', { status: 404 });
  return sendAudio(request, takePath(slug, take), take.file.endsWith('.mp4') ? 'audio/mp4' : 'audio/webm');
}

export async function DELETE(request: Request, { params }: Context) {
  const { slug, id } = await params;
  if (!isOwnPage(request)) return new Response('Wrong origin', { status: 403 });
  const take = await getTake(slug, id);
  if (take) await deleteTake(slug, take);
  return new Response(null, { status: 204 });
}
